from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from .admin import router as admin_router
from .auth import router as auth_router
from .config import settings
from .database import Base, engine
from .game import router as game_router
from .leaderboard import router as leaderboard_router


def ensure_schema_columns() -> None:
    """Safely add newly introduced columns to existing databases (SQLite & PostgreSQL)."""
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())
    if "users" in table_names:
        columns = {col["name"] for col in inspector.get_columns("users")}
        with engine.begin() as conn:
            if "email" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN email VARCHAR(255)"))
            if "is_hidden" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN is_hidden BOOLEAN NOT NULL DEFAULT FALSE"))
            if "github_id" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN github_id VARCHAR(64)"))
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_github_id ON users (github_id)"))
            if "discord_id" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN discord_id VARCHAR(64)"))
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_discord_id ON users (discord_id)"))
            if "username" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN username VARCHAR(64)"))
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username)"))
            if "password_hash" not in columns:
                conn.execute(text("ALTER TABLE users ADD COLUMN password_hash VARCHAR(256)"))
    if "streak_records" in table_names:
        columns = {col["name"] for col in inspector.get_columns("streak_records")}
        if "is_hidden" not in columns:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE streak_records ADD COLUMN is_hidden BOOLEAN NOT NULL DEFAULT FALSE"))


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_schema_columns()
    yield


app = FastAPI(
    title="臺灣擲筊模擬器 API",
    description="Taiwanese Jiaobei Simulator Backend (Vercel + Render Ready)",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(game_router)
app.include_router(leaderboard_router)
app.include_router(admin_router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}
