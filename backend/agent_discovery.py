"""Installed CLI and background process discovery for supported coding agents."""

from __future__ import annotations

import asyncio
import os
import re
import shutil
from pathlib import Path
from typing import Any

from database.types import AgentProvider

PROVIDER_SPECS: tuple[dict[str, Any], ...] = (
    {
        "id": "codex",
        "name": "Codex",
        "default_command": "codex",
        "version_pattern": r"(?:codex(?:-cli)?\s+)?\d[\w.+-]*",
        "process_tokens": ("codex",),
    },
    {
        "id": "antigravity",
        "name": "Antigravity",
        "default_command": "agy",
        "version_pattern": r"(?:agy\s+|antigravity\s+)?\d[\w.+-]*",
        "process_tokens": ("agy", "antigravity"),
    },
)


def resolve_executable(command: str) -> str | None:
    if not command:
        return None
    expanded = Path(command).expanduser()
    if expanded.is_absolute() or os.sep in command:
        return (
            str(expanded)
            if expanded.is_file() and os.access(expanded, os.X_OK)
            else None
        )
    found = shutil.which(command)
    if found:
        return found
    home = Path.home()
    for directory in (
        home / ".local" / "bin",
        Path("/opt/homebrew/bin"),
        Path("/usr/local/bin"),
    ):
        candidate = directory / command
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return None


async def probe_cli_version(
    executable: str | None, pattern: str = r"[\w.-]+(?:\s+\d[\w.+-]*)?"
) -> str | None:
    if not executable:
        return None
    try:
        process = await asyncio.create_subprocess_exec(
            executable,
            "--version",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
    except OSError:
        return None
    try:
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=3)
    except (TimeoutError, asyncio.CancelledError) as exc:
        if process.returncode is None:
            process.kill()
        await process.wait()
        if isinstance(exc, asyncio.CancelledError):
            raise
        return None
    if process.returncode != 0:
        return None
    first_line = stdout.decode(errors="replace").strip().splitlines()
    if not first_line:
        return None
    value = first_line[0].strip()
    if len(value) > 100 or not re.fullmatch(pattern, value, re.IGNORECASE):
        return None
    return value


async def detect_running_processes() -> list[str]:
    if os.name == "nt":
        return []
    try:
        process = await asyncio.create_subprocess_exec(
            "ps",
            "-axo",
            "comm=,args=",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=2)
    except (FileNotFoundError, OSError, TimeoutError):
        return []
    if process.returncode != 0:
        return []
    lines: list[str] = []
    for raw in stdout.decode(errors="replace").splitlines():
        line = raw.strip().lower()
        if line:
            lines.append(line)
    return lines


def _matches_background_agent(lines: list[str], tokens: tuple[str, ...]) -> bool:
    for line in lines:
        # Ignore this workbench backend/electron process itself.
        if "agent-workbench" in line or "agent_workbench" in line or "uiagg" in line:
            continue
        for token in tokens:
            if re.search(rf"(?:^|[/\s]){re.escape(token)}(?:$|[\s._-])", line):
                return True
    return False


async def discover_providers(
    commands: dict[AgentProvider, str],
) -> list[dict[str, Any]]:
    process_lines = await detect_running_processes()
    results: list[dict[str, Any]] = []
    for spec in PROVIDER_SPECS:
        provider_id: AgentProvider = spec["id"]
        configured = commands.get(provider_id) or spec["default_command"]
        executable = await asyncio.to_thread(resolve_executable, configured)
        version = await probe_cli_version(executable, spec["version_pattern"])
        running = _matches_background_agent(process_lines, spec["process_tokens"])
        results.append(
            {
                "id": provider_id,
                "name": spec["name"],
                "command": executable or configured,
                "installed": executable is not None,
                "version": version,
                "running_in_background": running,
            }
        )
    return results
