from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .auth import router as auth_router
from .config import settings
from .database import Base, engine
from .game import router as game_router
from .leaderboard import router as leaderboard_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="臺灣擲筊模擬器 API",
    description="Taiwanese Jiaobei Simulator Backend (Vercel + Render Ready)",
    version="1.0.0",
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


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}
