from sqlalchemy import Connection

STATEMENTS = (
    """
    CREATE TABLE IF NOT EXISTS app_preferences (
        key VARCHAR(100) NOT NULL PRIMARY KEY,
        value_json JSON,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL
    )
    """,
    "ALTER TABLE eval_config_snapshots ADD COLUMN provider VARCHAR(32) NOT NULL DEFAULT 'codex'",
    """
    CREATE TABLE sessions_v9 (
        id INTEGER NOT NULL PRIMARY KEY,
        workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
        provider VARCHAR(32) NOT NULL,
        status VARCHAR(32) NOT NULL,
        title VARCHAR(200),
        codex_thread_id VARCHAR(100),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP NOT NULL,
        CONSTRAINT session_status_valid CHECK (
            status IN ('idle', 'running', 'stopping', 'completed', 'failed', 'cancelled')
        ),
        CONSTRAINT session_provider_valid CHECK (
            provider IN ('codex', 'antigravity')
        )
    )
    """,
    """
    INSERT INTO sessions_v9 (
        id, workspace_id, provider, status, title, codex_thread_id, created_at, updated_at
    )
    SELECT
        id, workspace_id, provider, status, title, codex_thread_id, created_at, updated_at
    FROM sessions
    """,
    "DROP TABLE sessions",
    "ALTER TABLE sessions_v9 RENAME TO sessions",
    "CREATE INDEX IF NOT EXISTS ix_sessions_workspace_id ON sessions (workspace_id)",
    "CREATE INDEX IF NOT EXISTS ix_sessions_status ON sessions (status)",
    "CREATE INDEX IF NOT EXISTS ix_sessions_updated_at ON sessions (updated_at)",
)

FINGERPRINT = "\n".join(statement.strip() for statement in STATEMENTS)


def upgrade(connection: Connection) -> None:
    for statement in STATEMENTS:
        connection.exec_driver_sql(statement)
