from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import StreakRecord, User


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client, TestingSessionLocal
    app.dependency_overrides.clear()


def test_health_check(client):
    test_client, _ = client
    res = test_client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_guest_can_play_and_rename_but_excluded_from_leaderboard(client, monkeypatch):
    test_client, _ = client

    # 1. Guest login & rename
    login_res = test_client.post("/api/auth/guest", json={"display_name": "測試香客"})
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    rename_res = test_client.patch("/api/auth/me", json={"display_name": "自由改名香客"}, headers=headers)
    assert rename_res.status_code == 200
    assert rename_res.json()["display_name"] == "自由改名香客"

    # 2. Simulate 3 consecutive Shengjiao then 1 Xiaojiao
    outcomes = iter(["shengjiao", "shengjiao", "shengjiao", "xiaojiao"])
    monkeypatch.setattr("app.game.roll_jiaobei", lambda: next(outcomes))

    for expected_streak in (1, 2, 3):
        r = test_client.post("/api/game/throw", json={"wish_text": "事業順利"}, headers=headers)
        assert r.status_code == 200
        data = r.json()
        assert data["result"] == "shengjiao"
        assert data["current_streak"] == expected_streak
        assert data["is_new_personal_best"] is True

    # Guest active streak MUST NOT appear on leaderboard
    lb_active = test_client.get("/api/leaderboard?period=daily", headers=headers)
    assert lb_active.status_code == 200
    assert lb_active.json()["entries"] == []
    assert lb_active.json()["my_rank"] is None

    # 4th throw ends streak
    r_end = test_client.post("/api/game/throw", json={}, headers=headers)
    assert r_end.status_code == 200
    end_data = r_end.json()
    assert end_data["result"] == "xiaojiao"
    assert end_data["current_streak"] == 0
    assert end_data["ended_streak"] == 3
    assert end_data["best_streak"] == 3

    # Completed guest streak MUST STILL NOT appear on all-time leaderboard
    lb_all = test_client.get("/api/leaderboard?period=all_time", headers=headers)
    assert lb_all.status_code == 200
    assert lb_all.json()["entries"] == []

    # Personal history still works normally for guests
    hist = test_client.get("/api/game/history", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()["recent_throws"]) == 4
    assert hist.json()["top_streaks"][0]["streak_count"] == 3


def test_daily_weekly_alltime_boundaries_only_logged_in_users(client):
    test_client, SessionLocal = client
    db = SessionLocal()

    now_utc = datetime.now(timezone.utc)
    taipei_tz = timezone(timedelta(hours=8))
    now_taipei = now_utc.astimezone(taipei_tz)
    start_of_today_utc = now_taipei.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)

    u_today = User(display_name="今日王", is_guest=False, google_sub="google-sub-1")
    u_old = User(display_name="歷史王", is_guest=False, google_sub="google-sub-2")
    u_guest = User(display_name="未登入高分訪客", is_guest=True)
    db.add_all([u_today, u_old, u_guest])
    db.commit()
    db.refresh(u_today)
    db.refresh(u_old)
    db.refresh(u_guest)

    # Today's record (logged-in)
    db.add(
        StreakRecord(
            user_id=u_today.id,
            streak_count=5,
            ended_by="yinjiao",
            achieved_at=start_of_today_utc + timedelta(minutes=10),
        )
    )
    # 30 days ago record (logged-in)
    db.add(
        StreakRecord(
            user_id=u_old.id,
            streak_count=12,
            ended_by="xiaojiao",
            achieved_at=now_utc - timedelta(days=30),
        )
    )
    # Huge guest record today (must be excluded)
    db.add(
        StreakRecord(
            user_id=u_guest.id,
            streak_count=99,
            ended_by="xiaojiao",
            achieved_at=start_of_today_utc + timedelta(minutes=15),
        )
    )
    db.commit()
    db.close()

    daily = test_client.get("/api/leaderboard?period=daily").json()
    assert [e["display_name"] for e in daily["entries"]] == ["今日王"]

    weekly = test_client.get("/api/leaderboard?period=weekly").json()
    assert [e["display_name"] for e in weekly["entries"]] == ["今日王"]

    all_time = test_client.get("/api/leaderboard?period=all_time").json()
    assert [e["display_name"] for e in all_time["entries"]] == ["歷史王", "今日王"]
    assert all_time["entries"][0]["best_streak"] == 12
