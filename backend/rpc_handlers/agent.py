"""Registered coding-agent discovery and preference RPC handlers."""

from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from agent_discovery import discover_providers
from database import models
from database.schemas import AgentPreferencesSet
from database.types import AgentProvider
from rpc_handlers.common import _params
from rpc_registry import rpc
from settings import settings

DEFAULT_PROVIDER_KEY = "default_provider"
ONBOARDING_COMPLETED_KEY = "onboarding_completed"


async def read_agent_preferences(db: AsyncSession) -> tuple[AgentProvider, bool]:
    default_row = await db.get(models.AppPreference, DEFAULT_PROVIDER_KEY)
    onboarding_row = await db.get(models.AppPreference, ONBOARDING_COMPLETED_KEY)
    raw_provider = default_row.value_json if default_row else None
    default_provider: AgentProvider = (
        raw_provider if raw_provider in {"codex", "antigravity"} else "codex"
    )
    onboarding_completed = bool(onboarding_row.value_json) if onboarding_row else False
    return default_provider, onboarding_completed


class AgentHandlers:
    @rpc("agent.providers.list")
    async def _rpc_agent_providers_list(
        self, method: str, params: dict[str, Any], db: AsyncSession
    ) -> Any:
        providers = await discover_providers(
            {
                "codex": settings.codex_command,
                "antigravity": settings.antigravity_command,
            }
        )
        default_provider, onboarding_completed = await read_agent_preferences(db)
        detected_background = next(
            (item["id"] for item in providers if item["running_in_background"]),
            None,
        )
        recommended_provider: AgentProvider = detected_background or next(
            (item["id"] for item in providers if item["installed"]),
            default_provider,
        )
        return {
            "providers": providers,
            "default_provider": default_provider,
            "onboarding_completed": onboarding_completed,
            "detected_background_provider": detected_background,
            "recommended_provider": recommended_provider,
        }

    @rpc("agent.preferences.set")
    async def _rpc_agent_preferences_set(
        self, method: str, params: dict[str, Any], db: AsyncSession
    ) -> Any:
        values = _params(AgentPreferencesSet, params)
        default_row = await db.get(models.AppPreference, DEFAULT_PROVIDER_KEY)
        if default_row is None:
            db.add(
                models.AppPreference(
                    key=DEFAULT_PROVIDER_KEY, value_json=values.default_provider
                )
            )
        else:
            default_row.value_json = values.default_provider
        onboarding_row = await db.get(models.AppPreference, ONBOARDING_COMPLETED_KEY)
        if onboarding_row is None:
            db.add(
                models.AppPreference(
                    key=ONBOARDING_COMPLETED_KEY,
                    value_json=values.onboarding_completed,
                )
            )
        else:
            onboarding_row.value_json = values.onboarding_completed
        await db.commit()
        return {
            "default_provider": values.default_provider,
            "onboarding_completed": values.onboarding_completed,
        }
