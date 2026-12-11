from __future__ import annotations

import sys
from pathlib import Path

import pytest

from agent_runtime import (
    AgentRuntimeManager,
    AntigravityAgentAdapter,
    ExecutionOptions,
)
from database.schemas import RpcRequest
from event_broker import EventBroker


def test_antigravity_adapter_builds_expected_cli_command(tmp_path: Path) -> None:
    adapter = AntigravityAgentAdapter(command="agy")
    cmd = adapter.build_command(
        str(tmp_path),
        "Fix bug",
        thread_id="conv-123",
        options=ExecutionOptions(
            model="gemini-3-pro",
            reasoning_effort="high",
            sandbox="read-only",
        ),
    )
    assert cmd == [
        "agy",
        "--output-format",
        "stream-json",
        "--sandbox",
        "--mode",
        "plan",
        "--model",
        "gemini-3-pro",
        "--effort",
        "high",
        "--conversation",
        "conv-123",
        "--print",
        "Fix bug",
    ]


@pytest.mark.asyncio
async def test_antigravity_stream_json_events_normalize_to_thread_text_and_usage(
    tmp_path: Path,
) -> None:
    script = tmp_path / "fake_agy.py"
    script.write_text(
        "\n".join(
            [
                "import json",
                'print(json.dumps({"event": "init", "conversation_id": "agy-conv-42", "init": {"cwd": "."}}))',
                'print(json.dumps({"event": "step_update", "step_update": {"step_index": 1, "state": "ACTIVE", "step_type": "agent_response", "text_delta": "hello"}}))',
                'print(json.dumps({"event": "step_update", "step_update": {"step_index": 1, "state": "DONE", "step_type": "agent_response", "text_delta": " world"}}))',
                'print(json.dumps({"event": "result", "result": {"conversation_id": "agy-conv-42", "status": "SUCCESS", "response": "hello world", "usage": {"input_tokens": 100, "cache_read_tokens": 25, "output_tokens": 12, "thinking_tokens": 7}}}))',
            ]
        )
    )

    class ScriptAdapter(AntigravityAgentAdapter):
        def build_command(self, workspace_path, prompt, thread_id, options=None):
            return [sys.executable, str(script)]

    recorded: list[tuple[str, dict]] = []

    async def persist_event(session_id, run_id, event_type, payload, source_event_id):
        recorded.append((event_type, payload))
        from event_broker import AgentEvent

        return AgentEvent(
            session_id=session_id,
            run_id=run_id,
            type=event_type,
            payload=payload,
            sequence=len(recorded),
            created_at="2026-12-11T00:00:00Z",
        )

    broker = EventBroker()
    adapter = ScriptAdapter()
    runtime = AgentRuntimeManager(
        broker,
        adapter,
        persist_event,
        adapters={"codex": adapter, "antigravity": adapter},
    )
    await runtime.start(1, 10, str(tmp_path), "say hi", provider="antigravity")
    await runtime.wait(10)

    by_type = {event_type: payload for event_type, payload in recorded}
    assert by_type["codex.thread.started"]["thread_id"] == "agy-conv-42"
    assert by_type["assistant.text"]["content"] == "hello world"
    assert by_type["codex.turn.completed"]["usage"] == {
        "input_tokens": 100,
        "cached_input_tokens": 25,
        "output_tokens": 12,
        "reasoning_output_tokens": 7,
    }


@pytest.mark.asyncio
async def test_agent_preferences_and_provider_session_and_config(
    tmp_path: Path, monkeypatch
) -> None:
    import main as app_main

    monkeypatch.setenv("LOCAL_AUTH_TOKEN", "test-token")
    db_path = tmp_path / "multi_agent.db"
    monkeypatch.setattr(
        app_main.settings, "database_url", f"sqlite+aiosqlite:///{db_path}"
    )
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}")
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    monkeypatch.setattr(app_main, "engine", engine)
    monkeypatch.setattr(app_main, "SessionLocal", session_factory)

    from database.migrations import run_migrations

    await run_migrations(engine, database_url=f"sqlite+aiosqlite:///{db_path}")
    dispatcher = app_main.RpcDispatcher(
        runtime=None,  # type: ignore[arg-type]
        event_broker=EventBroker(),
    )
    async with session_factory() as db:
        listed = await dispatcher.dispatch(
            RpcRequest(jsonrpc="2.0", id=1, method="agent.providers.list", params={}),
            db,
        )
        assert "result" in listed
        assert listed["result"]["onboarding_completed"] is False
        assert {item["id"] for item in listed["result"]["providers"]} == {
            "codex",
            "antigravity",
        }

        saved = await dispatcher.dispatch(
            RpcRequest(
                jsonrpc="2.0",
                id=2,
                method="agent.preferences.set",
                params={
                    "default_provider": "antigravity",
                    "onboarding_completed": True,
                },
            ),
            db,
        )
        assert saved["result"] == {
            "default_provider": "antigravity",
            "onboarding_completed": True,
        }

        ws_dir = tmp_path / "repo"
        ws_dir.mkdir()
        ws = await dispatcher.dispatch(
            RpcRequest(
                jsonrpc="2.0",
                id=3,
                method="workspace.create",
                params={"path": str(ws_dir), "name": "repo"},
            ),
            db,
        )
        session = await dispatcher.dispatch(
            RpcRequest(
                jsonrpc="2.0",
                id=4,
                method="session.create",
                params={"workspace_id": ws["result"]["id"]},
            ),
            db,
        )
        assert session["result"]["provider"] == "antigravity"

        cfg = await dispatcher.dispatch(
            RpcRequest(
                jsonrpc="2.0",
                id=5,
                method="eval.config.capture",
                params={
                    "name": "AGY High",
                    "provider": "antigravity",
                    "reasoning_effort": "high",
                },
            ),
            db,
        )
        assert cfg["result"]["snapshot"]["provider"] == "antigravity"
    await engine.dispose()
