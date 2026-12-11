from typing import Literal

AgentProvider = Literal["codex", "antigravity"]
SessionStatus = Literal[
    "idle", "running", "stopping", "completed", "failed", "cancelled"
]
RunStatus = Literal["queued", "running", "stopping", "completed", "failed", "cancelled"]
RunKind = Literal["chat", "eval"]
MessageRole = Literal["user", "assistant"]
