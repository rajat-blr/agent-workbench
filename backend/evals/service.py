"""Evals service composition and constant-time registered RPC routing."""

from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from artifacts import ArtifactStore
from evals.attempts import AttemptsHandlers
from evals.cases import CasesHandlers
from evals.common import EvalServiceError, _revision_payload
from evals.configs import ConfigsHandlers
from evals.experiments import ExperimentsHandlers
from evals.scheduler import EvalScheduler
from evals.suites import SuitesHandlers
from evals.worktrees import WorktreeService
from event_broker import EventBroker
from rpc_registry import bind_handlers

__all__ = ["EvalService", "EvalServiceError", "_revision_payload"]

_READ_ONLY_SUFFIXES = (
    ".list",
    ".get",
    ".diff",
    ".preflight",
    ".steps",
    ".events",
    ".artifact",
    ".subscribe",
    ".unsubscribe",
)


class EvalService(
    CasesHandlers,
    ExperimentsHandlers,
    AttemptsHandlers,
    SuitesHandlers,
    ConfigsHandlers,
):
    def __init__(
        self,
        worktrees: WorktreeService,
        scheduler: EvalScheduler | None = None,
        artifact_store: ArtifactStore | None = None,
        cli_command: str | None = None,
        event_broker: EventBroker | None = None,
        provider_commands: dict[str, str] | None = None,
    ) -> None:
        self.worktrees = worktrees
        self.scheduler = scheduler
        self.artifact_store = artifact_store
        self.cli_command = cli_command
        self.event_broker = event_broker
        self.provider_commands = provider_commands or {}
        self._rpc_handlers = bind_handlers(self)

    async def dispatch(
        self, method: str, params: dict[str, Any], db: AsyncSession
    ) -> Any:
        handler = self._rpc_handlers.get(method)
        if handler is None:
            raise NotImplementedError(f"Unknown method: {method}")
        result = await handler(method, params, db)
        event_broker = getattr(self, "event_broker", None)
        if event_broker is not None and not method.endswith(_READ_ONLY_SUFFIXES):
            event_broker.publish_eval_catalog({"method": method})
        return result
