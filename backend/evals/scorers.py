from __future__ import annotations

import asyncio
import fnmatch
import json
import os
import re
import signal
import tempfile
from contextlib import suppress
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

ScoreStatus = Literal["pass", "fail", "unavailable"]
AttemptOutcome = Literal["pass", "fail", "infra_error"]
FileAssertionKind = Literal["exists", "absent", "contains", "regex", "json_value"]
MAX_EVIDENCE_CHARS = 16_000
MAX_COMMAND_OUTPUT_BYTES = 4 * 1024 * 1024
MAX_SPOOLED_OUTPUT_BYTES = 32 * 1024 * 1024
SPOOL_MEMORY_THRESHOLD_BYTES = 64 * 1024


@dataclass(frozen=True)
class ScoreResult:
    scorer_key: str
    version: int
    required: bool
    status: ScoreStatus
    passed: bool | None
    value: dict[str, Any]
    summary: str
    evidence: dict[str, Any]
    full_output: dict[str, str] | None = None


@dataclass(frozen=True)
class CommandScorerSpec:
    key: str
    argv: tuple[str, ...]
    expected_exit_codes: tuple[int, ...] = (0,)
    timeout_seconds: float = 120
    environment: dict[str, str] = field(default_factory=dict)
    required: bool = True
    max_output_bytes: int = MAX_COMMAND_OUTPUT_BYTES


@dataclass(frozen=True)
class FileAssertionSpec:
    key: str
    path: str
    assertion: FileAssertionKind
    expected: Any = None
    json_path: str | None = None
    required: bool = True


@dataclass(frozen=True)
class DiffConstraintSpec:
    key: str
    allowed: tuple[str, ...] = ()
    forbidden: tuple[str, ...] = ()
    required_paths: tuple[str, ...] = ()
    required: bool = True


@dataclass(frozen=True)
class RubricJudgeSpec:
    key: str
    rubric: str
    command: tuple[str, ...] = ()
    timeout_seconds: float = 120
    required: bool = False


def _bounded(text: str) -> tuple[str, bool]:
    if len(text) <= MAX_EVIDENCE_CHARS:
        return text, False
    return text[:MAX_EVIDENCE_CHARS] + "\n… [truncated]", True


def _safe_path(worktree: str | Path, relative_path: str) -> Path:
    root = Path(worktree).resolve()
    requested = Path(relative_path)
    if requested.is_absolute():
        raise ValueError("Scorer paths must be relative to the worktree")
    candidate = (root / requested).resolve()
    if not candidate.is_relative_to(root):
        raise ValueError("Scorer path escapes the worktree")
    return candidate


def _write_json_string_stream(
    writer: Any, spool: tempfile.SpooledTemporaryFile[bytes]
) -> None:
    """Stream a spooled byte file as a JSON-escaped string in 64 KiB chunks."""
    spool.seek(0)
    writer.write(b'"')
    while chunk := spool.read(64 * 1024):
        encoded = json.dumps(chunk.decode(errors="replace"), ensure_ascii=False)
        writer.write(encoded[1:-1].encode("utf-8"))
    writer.write(b'"')


def write_spooled_scorer_artifact(
    artifact_store: Any,
    run_id: int,
    scorer_key: str,
    stdout_spool: tempfile.SpooledTemporaryFile[bytes],
    stderr_spool: tempfile.SpooledTemporaryFile[bytes],
) -> Any:
    writer = artifact_store.open_writer(
        run_id,
        "scorer_output",
        {"scorer_key": scorer_key, "content_type": "application/json"},
    )
    try:
        writer.write(b'{"stdout":')
        _write_json_string_stream(writer, stdout_spool)
        writer.write(b',"stderr":')
        _write_json_string_stream(writer, stderr_spool)
        writer.write(b"}")
        return writer.finish()
    except (OSError, RuntimeError, ValueError):
        writer.abort()
        raise


async def score_command(
    spec: CommandScorerSpec,
    worktree: str | Path,
    *,
    capture_full_output: bool = False,
    artifact_store: Any = None,
    run_id: int | None = None,
) -> ScoreResult:
    if not spec.argv:
        return ScoreResult(
            spec.key,
            1,
            spec.required,
            "unavailable",
            None,
            {},
            "Command scorer has no executable",
            {},
        )
    environment = {
        key: value
        for key, value in os.environ.items()
        if key in {"HOME", "LANG", "LC_ALL", "LC_CTYPE", "PATH", "TMPDIR"}
    }
    environment.update(spec.environment)
    process_options = {"start_new_session": True} if os.name != "nt" else {}
    try:
        process = await asyncio.create_subprocess_exec(
            *spec.argv,
            cwd=str(await asyncio.to_thread(Path(worktree).resolve)),
            env=environment,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            **process_options,
        )
    except (FileNotFoundError, PermissionError, OSError) as exc:
        return ScoreResult(
            spec.key,
            1,
            spec.required,
            "unavailable",
            None,
            {},
            "Command scorer could not start",
            {"error": str(exc)},
        )

    async def read_output(
        stream: asyncio.StreamReader,
        spool: tempfile.SpooledTemporaryFile[bytes],
    ) -> int:
        total = 0
        while chunk := await stream.read(64 * 1024):
            total += len(chunk)
            if total > spec.max_output_bytes:
                raise OverflowError("Scorer output limit exceeded")
            spool.write(chunk)
        return total

    with (
        tempfile.SpooledTemporaryFile(
            max_size=SPOOL_MEMORY_THRESHOLD_BYTES, mode="w+b"
        ) as stdout_spool,
        tempfile.SpooledTemporaryFile(
            max_size=SPOOL_MEMORY_THRESHOLD_BYTES, mode="w+b"
        ) as stderr_spool,
    ):
        tasks = [
            asyncio.create_task(read_output(process.stdout, stdout_spool)),
            asyncio.create_task(read_output(process.stderr, stderr_spool)),
            asyncio.create_task(process.wait()),
        ]
        try:
            await asyncio.wait_for(asyncio.gather(*tasks), timeout=spec.timeout_seconds)
        except (TimeoutError, OverflowError, asyncio.CancelledError) as exc:
            if os.name != "nt":
                with suppress(ProcessLookupError):
                    os.killpg(process.pid, signal.SIGKILL)
            elif process.returncode is None:
                process.kill()
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            # Drain residual pipe buffers after killing the group so paused transports
            # cannot prevent process reaping after an output-limit failure.
            await process.communicate()
            if isinstance(exc, asyncio.CancelledError):
                raise
            oversized = isinstance(exc, OverflowError)
            return ScoreResult(
                spec.key,
                1,
                spec.required,
                "unavailable",
                None,
                {"output_limit_bytes_per_stream": spec.max_output_bytes}
                if oversized
                else {"timeout_seconds": spec.timeout_seconds},
                "Command scorer exceeded the output limit"
                if oversized
                else "Command scorer timed out",
                {},
            )
        stdout_spool.seek(0)
        stderr_spool.seek(0)
        stdout_head = stdout_spool.read((MAX_EVIDENCE_CHARS + 1) * 4).decode(
            errors="replace"
        )
        stderr_head = stderr_spool.read((MAX_EVIDENCE_CHARS + 1) * 4).decode(
            errors="replace"
        )
        stdout_preview, stdout_truncated = _bounded(stdout_head)
        stderr_preview, stderr_truncated = _bounded(stderr_head)
        stored_artifact = None
        full_output: dict[str, str] | None = None
        if capture_full_output and (stdout_truncated or stderr_truncated):
            if artifact_store is not None and run_id is not None:
                stored_artifact = write_spooled_scorer_artifact(
                    artifact_store, run_id, spec.key, stdout_spool, stderr_spool
                )
            else:
                stdout_spool.seek(0)
                stderr_spool.seek(0)
                full_output = {
                    "stdout": stdout_spool.read().decode(errors="replace"),
                    "stderr": stderr_spool.read().decode(errors="replace"),
                }
    passed = process.returncode in spec.expected_exit_codes
    evidence: dict[str, Any] = {
        "argv": list(spec.argv),
        "stdout": stdout_preview,
        "stderr": stderr_preview,
        "stdout_truncated": stdout_truncated,
        "stderr_truncated": stderr_truncated,
    }
    if stored_artifact is not None:
        evidence["_stored_artifact"] = stored_artifact
    return ScoreResult(
        spec.key,
        1,
        spec.required,
        "pass" if passed else "fail",
        passed,
        {"exit_code": process.returncode},
        "Command exited with an accepted code"
        if passed
        else f"Command exited with code {process.returncode}",
        evidence,
        full_output,
    )


def _json_value(value: Any, path: str) -> Any:
    current = value
    for component in path.split(".") if path else ():
        if isinstance(current, list):
            current = current[int(component)]
        elif isinstance(current, dict):
            current = current[component]
        else:
            raise KeyError(component)
    return current


def score_file_assertion(spec: FileAssertionSpec, worktree: str | Path) -> ScoreResult:
    try:
        path = _safe_path(worktree, spec.path)
        exists = path.exists()
        actual: Any = None
        if spec.assertion == "exists":
            passed = exists
        elif spec.assertion == "absent":
            passed = not exists
        elif not exists or not path.is_file():
            passed = False
        elif spec.assertion == "contains":
            actual = path.read_text(errors="replace")
            passed = str(spec.expected) in actual
        elif spec.assertion == "regex":
            actual = path.read_text(errors="replace")
            passed = re.search(str(spec.expected), actual) is not None
        elif spec.assertion == "json_value":
            actual = _json_value(json.loads(path.read_text()), spec.json_path or "")
            passed = actual == spec.expected
        else:
            raise ValueError(f"Unsupported file assertion: {spec.assertion}")
    except (
        OSError,
        UnicodeError,
        json.JSONDecodeError,
        KeyError,
        IndexError,
        ValueError,
        re.error,
    ) as exc:
        return ScoreResult(
            spec.key,
            1,
            spec.required,
            "unavailable",
            None,
            {},
            "File assertion could not be evaluated",
            {"path": spec.path, "error": str(exc)},
        )
    return ScoreResult(
        spec.key,
        1,
        spec.required,
        "pass" if passed else "fail",
        passed,
        {"actual": actual if spec.assertion == "json_value" else exists},
        f"File assertion {spec.assertion} {'passed' if passed else 'failed'}",
        {"path": spec.path},
    )


def _matches(path: str, patterns: tuple[str, ...]) -> bool:
    return any(fnmatch.fnmatchcase(path, pattern) for pattern in patterns)


def score_diff_constraints(
    spec: DiffConstraintSpec, changed_paths: set[str]
) -> ScoreResult:
    outside_allowed = (
        sorted(path for path in changed_paths if not _matches(path, spec.allowed))
        if spec.allowed
        else []
    )
    forbidden = sorted(path for path in changed_paths if _matches(path, spec.forbidden))
    missing_required = sorted(
        pattern
        for pattern in spec.required_paths
        if not any(fnmatch.fnmatchcase(path, pattern) for path in changed_paths)
    )
    passed = not outside_allowed and not forbidden and not missing_required
    return ScoreResult(
        spec.key,
        1,
        spec.required,
        "pass" if passed else "fail",
        passed,
        {"changed_paths": sorted(changed_paths)},
        "Diff constraints passed" if passed else "Diff constraints failed",
        {
            "outside_allowed": outside_allowed,
            "forbidden": forbidden,
            "missing_required": missing_required,
        },
    )


def score_tamper(
    changed_paths: set[str], forbidden_paths: tuple[str, ...], *, required: bool = True
) -> ScoreResult:
    return score_diff_constraints(
        DiffConstraintSpec(
            key="tamper",
            forbidden=forbidden_paths,
            required=required,
        ),
        changed_paths,
    )


async def score_rubric_judge(
    spec: RubricJudgeSpec,
    worktree: str | Path,
) -> ScoreResult:
    """Run an explicit external judge command and parse its JSON pass/reason verdict."""
    if not spec.command or not spec.rubric.strip():
        return ScoreResult(
            spec.key,
            1,
            spec.required,
            "unavailable",
            None,
            {},
            "Rubric judge requires both a command and rubric text",
            {"scorer_kind": "judge"},
        )
    result = await score_command(
        CommandScorerSpec(
            key=spec.key,
            argv=spec.command,
            timeout_seconds=spec.timeout_seconds,
            environment={"EVAL_RUBRIC": spec.rubric},
            required=spec.required,
        ),
        worktree,
    )
    if result.status == "unavailable":
        return ScoreResult(
            spec.key,
            1,
            spec.required,
            "unavailable",
            None,
            result.value,
            f"Judge unavailable: {result.summary}",
            {**result.evidence, "scorer_kind": "judge"},
        )
    stdout = str(result.evidence.get("stdout", "")).strip()
    passed: bool | None = None
    reason = ""
    try:
        parsed = json.loads(stdout.splitlines()[-1]) if stdout else {}
        if isinstance(parsed, dict) and isinstance(parsed.get("passed"), bool):
            passed = parsed["passed"]
            reason = str(parsed.get("reason") or "")
    except (json.JSONDecodeError, IndexError):
        pass
    if passed is None:
        return ScoreResult(
            spec.key,
            1,
            spec.required,
            "unavailable",
            None,
            result.value,
            "Judge did not return a valid JSON verdict with boolean 'passed'",
            {**result.evidence, "scorer_kind": "judge", "rubric": spec.rubric[:500]},
        )
    return ScoreResult(
        spec.key,
        1,
        spec.required,
        "pass" if passed else "fail",
        passed,
        {"judge_passed": passed},
        reason or ("Judge passed rubric" if passed else "Judge failed rubric"),
        {**result.evidence, "scorer_kind": "judge", "rubric": spec.rubric[:500]},
    )


def classify_required_scores(scores: list[ScoreResult]) -> AttemptOutcome:
    required = [score for score in scores if score.required]
    if not required or any(score.status == "unavailable" for score in required):
        return "infra_error"
    if any(score.status == "fail" for score in required):
        return "fail"
    return "pass"
