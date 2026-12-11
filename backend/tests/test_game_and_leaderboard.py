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

    from app import auth as auth_mod

    auth_mod.login_rate_limiter.clear()
    auth_mod.register_rate_limiter.clear()
    auth_mod.guest_rate_limiter.clear()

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
    monkeypatch.setattr("app.game.THROW_COOLDOWN_SECONDS", 0)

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


def test_admin_endpoints_and_authorization(client, monkeypatch):
    from app.auth import create_access_token
    from app.config import settings

    test_client, SessionLocal = client
    monkeypatch.setattr(settings, "admin_emails", "admin@example.com")

    db = SessionLocal()
    admin_user = User(
        display_name="管理員",
        email="admin@example.com",
        email_verified=True,
        is_guest=False,
        google_sub="sub-admin",
    )
    normal_user = User(
        display_name="惡意玩家",
        email="player@example.com",
        email_verified=True,
        is_guest=False,
        google_sub="sub-player",
        current_streak=50,
    )
    legacy_guest = User(display_name="舊訪客", is_guest=True, current_streak=10)
    db.add_all([admin_user, normal_user, legacy_guest])
    db.commit()
    db.refresh(admin_user)
    db.refresh(normal_user)
    db.refresh(legacy_guest)

    bad_record = StreakRecord(user_id=normal_user.id, streak_count=999, ended_by="xiaojiao", wish_text="異常測試")
    guest_record = StreakRecord(user_id=legacy_guest.id, streak_count=10, ended_by="yinjiao")
    db.add_all([bad_record, guest_record])
    db.commit()
    db.refresh(bad_record)
    bad_record_id = bad_record.id
    normal_user_id = normal_user.id
    admin_user_id = admin_user.id
    db.close()

    normal_headers = {"Authorization": f"Bearer {create_access_token(normal_user_id)}"}
    admin_headers = {"Authorization": f"Bearer {create_access_token(admin_user_id)}"}

    # Non-admin must be rejected with 403
    assert test_client.get("/api/admin/streaks", headers=normal_headers).status_code == 403
    assert test_client.get("/api/admin/users", headers=normal_headers).status_code == 403
    assert test_client.get("/api/auth/me", headers=normal_headers).json()["is_admin"] is False

    # Admin sees registered vs guest records completely separated
    assert test_client.get("/api/auth/me", headers=admin_headers).json()["is_admin"] is True
    reg_streaks = test_client.get("/api/admin/streaks?user_type=registered&q=異常&min_streak=100", headers=admin_headers)
    assert reg_streaks.status_code == 200
    assert reg_streaks.json()["total"] == 1
    assert reg_streaks.json()["stats"]["guest_users"] == 1
    assert reg_streaks.json()["stats"]["guest_streaks"] == 1

    guest_streaks = test_client.get("/api/admin/streaks?user_type=guest", headers=admin_headers)
    assert guest_streaks.status_code == 200
    assert guest_streaks.json()["total"] == 1
    assert guest_streaks.json()["items"][0]["display_name"] == "舊訪客"

    guest_users = test_client.get("/api/admin/users?user_type=guest", headers=admin_headers)
    assert guest_users.status_code == 200
    assert guest_users.json()["total"] == 1

    # Initially normal_user is on all_time leaderboard
    assert len(test_client.get("/api/leaderboard?period=all_time").json()["entries"]) == 1

    # Hide user -> disappears from leaderboard, appears in visibility=hidden filter
    hide_res = test_client.post(f"/api/admin/users/{normal_user_id}/toggle-hide", headers=admin_headers)
    assert hide_res.status_code == 200
    assert hide_res.json()["is_hidden"] is True
    assert test_client.get("/api/leaderboard?period=all_time").json()["entries"] == []
    assert test_client.get("/api/admin/users?visibility=hidden", headers=admin_headers).json()["total"] == 1

    # Unhide user -> reappears on leaderboard
    unhide_res = test_client.post(f"/api/admin/users/{normal_user_id}/toggle-hide", headers=admin_headers)
    assert unhide_res.json()["is_hidden"] is False
    assert len(test_client.get("/api/leaderboard?period=all_time").json()["entries"]) == 1

    # Batch hide & unhide users
    batch_hide = test_client.post(
        "/api/admin/users/batch-hide",
        json={"ids": [normal_user_id], "hidden": True},
        headers=admin_headers,
    )
    assert batch_hide.status_code == 200
    assert batch_hide.json()["updated"] == 1
    assert test_client.get("/api/leaderboard?period=all_time").json()["entries"] == []

    batch_unhide = test_client.post(
        "/api/admin/users/batch-hide",
        json={"ids": [normal_user_id], "hidden": False},
        headers=admin_headers,
    )
    assert batch_unhide.status_code == 200
    assert len(test_client.get("/api/leaderboard?period=all_time").json()["entries"]) == 1

    # Hide specific streak record -> record hidden, only active streak (50) remains
    assert test_client.post(f"/api/admin/streaks/{bad_record_id}/toggle-hide", headers=admin_headers).json()["is_hidden"] is True
    assert test_client.get("/api/leaderboard?period=all_time").json()["entries"][0]["best_streak"] == 50

    # Purge legacy guests
    purge = test_client.delete("/api/admin/guests", headers=admin_headers)
    assert purge.status_code == 200
    assert purge.json()["deleted_guests"] == 1

    # Reset streak, delete record, delete user
    assert test_client.post(f"/api/admin/users/{normal_user_id}/reset-streak", headers=admin_headers).status_code == 200
    assert test_client.delete(f"/api/admin/streaks/{bad_record_id}", headers=admin_headers).status_code == 200
    assert test_client.delete(f"/api/admin/users/{admin_user_id}", headers=admin_headers).status_code == 400
    assert test_client.delete(f"/api/admin/users/{normal_user_id}", headers=admin_headers).status_code == 200


def test_password_register_login_and_guest_merge(client, monkeypatch):
    test_client, _ = client
    monkeypatch.setattr("app.game.THROW_COOLDOWN_SECONDS", 0)

    # 1. Guest plays and gets 4 consecutive Shengjiao
    guest_res = test_client.post("/api/auth/guest", json={"display_name": "好運訪客"})
    assert guest_res.status_code == 200
    guest_token = guest_res.json()["access_token"]
    guest_headers = {"Authorization": f"Bearer {guest_token}"}

    monkeypatch.setattr("app.game.roll_jiaobei", lambda: "shengjiao")
    for _ in range(4):
        assert test_client.post("/api/game/throw", json={"wish_text": "中大獎"}, headers=guest_headers).status_code == 200

    # Guest is NOT on leaderboard yet
    assert test_client.get("/api/leaderboard?period=daily").json()["entries"] == []

    # 2. Register with account + password and seamlessly merge guest record!
    reg = test_client.post(
        "/api/auth/register",
        json={
            "account": "lucky_player@example.com",
            "password": "mysecretpassword",
            "display_name": "轉正香客",
            "merge_guest_token": guest_token,
        },
    )
    assert reg.status_code == 200
    reg_data = reg.json()
    assert reg_data["merged_guest_records"] >= 4
    assert reg_data["user"]["current_streak"] == 4
    assert reg_data["user"]["is_guest"] is False

    # Merged streak immediately appears on daily leaderboard!
    lb = test_client.get("/api/leaderboard?period=daily").json()
    assert len(lb["entries"]) == 1
    assert lb["entries"][0]["display_name"] == "轉正香客"
    assert lb["entries"][0]["best_streak"] == 4

    # Duplicate registration rejected
    dup = test_client.post(
        "/api/auth/register",
        json={"account": "lucky_player@example.com", "password": "anotherpassword"},
    )
    assert dup.status_code == 409

    # Wrong password rejected, correct password succeeds
    bad_login = test_client.post(
        "/api/auth/login",
        json={"account": "lucky_player@example.com", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    ok_login = test_client.post(
        "/api/auth/login",
        json={"account": "lucky_player@example.com", "password": "mysecretpassword"},
    )
    assert ok_login.status_code == 200
    assert ok_login.json()["user"]["best_streak"] == 4


def test_throw_rate_limiting(client, monkeypatch):
    from app import game as game_mod

    test_client, _ = client
    game_mod._last_throw_monotonic.clear()
    monkeypatch.setattr("app.game.THROW_COOLDOWN_SECONDS", 5.0)

    guest = test_client.post("/api/auth/guest", json={"display_name": "手速王"}).json()
    headers = {"Authorization": f"Bearer {guest['access_token']}"}

    first = test_client.post("/api/game/throw", json={}, headers=headers)
    assert first.status_code == 200

    second = test_client.post("/api/game/throw", json={}, headers=headers)
    assert second.status_code == 429


def test_security_hardening_regressions(client, monkeypatch):
    from app import auth as auth_mod
    from app.config import settings

    test_client, SessionLocal = client
    monkeypatch.setattr(settings, "admin_emails", "boss@example.com")

    # 1. Password registration with an admin's email MUST NOT grant admin privileges
    spoof = test_client.post(
        "/api/auth/register",
        json={"account": "boss@example.com", "password": "password123", "display_name": "假管理員"},
    )
    assert spoof.status_code == 200
    assert spoof.json()["user"]["is_admin"] is False
    spoof_headers = {"Authorization": f"Bearer {spoof.json()['access_token']}"}
    assert test_client.get("/api/admin/users", headers=spoof_headers).status_code == 403

    # 2. Admin user sorting ranks active streak (20) above completed streak (1)
    db = SessionLocal()
    real_admin = User(
        display_name="真管理員",
        email="boss@example.com",
        email_verified=True,
        is_guest=False,
        google_sub="sub-boss",
        current_streak=0,
    )
    active_champ = User(
        display_name="連勝進行王",
        email="active@example.com",
        email_verified=True,
        is_guest=False,
        google_sub="sub-active",
        current_streak=20,
    )
    small_completed = User(
        display_name="小分玩家",
        email="small@example.com",
        email_verified=True,
        is_guest=False,
        google_sub="sub-small",
        current_streak=0,
    )
    db.add_all([real_admin, active_champ, small_completed])
    db.commit()
    db.refresh(real_admin)
    db.refresh(small_completed)
    db.add(StreakRecord(user_id=small_completed.id, streak_count=1, ended_by="xiaojiao"))
    db.commit()
    real_admin_id = real_admin.id
    db.close()

    admin_headers = {"Authorization": f"Bearer {auth_mod.create_access_token(real_admin_id)}"}
    users_page = test_client.get("/api/admin/users?user_type=registered&sort=streak_desc", headers=admin_headers).json()
    assert users_page["items"][0]["display_name"] == "連勝進行王"

    # 3. Auth login rate limiter blocks brute-force bursts
    monkeypatch.setattr(auth_mod.login_rate_limiter, "max_requests", 2)
    assert test_client.post("/api/auth/login", json={"account": "boss@example.com", "password": "bad"}).status_code == 401
    assert test_client.post("/api/auth/login", json={"account": "boss@example.com", "password": "bad"}).status_code == 401
    assert test_client.post("/api/auth/login", json={"account": "boss@example.com", "password": "bad"}).status_code == 429


def test_personal_stats_change_password_and_sse_broadcast(client, monkeypatch):
    test_client, _ = client
    monkeypatch.setattr("app.game.THROW_COOLDOWN_SECONDS", 0)

    # Register password user
    reg = test_client.post(
        "/api/auth/register",
        json={"account": "pw_user", "password": "oldpassword", "display_name": "改密碼玩家"},
    )
    assert reg.status_code == 200
    assert reg.json()["user"]["has_password"] is True
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Change password validation & success
    bad_pw = test_client.post(
        "/api/auth/change-password",
        json={"current_password": "wrong", "new_password": "newpassword123"},
        headers=headers,
    )
    assert bad_pw.status_code == 401

    ok_pw = test_client.post(
        "/api/auth/change-password",
        json={"current_password": "oldpassword", "new_password": "newpassword123"},
        headers=headers,
    )
    assert ok_pw.status_code == 200

    assert test_client.post("/api/auth/login", json={"account": "pw_user", "password": "oldpassword"}).status_code == 401
    assert test_client.post("/api/auth/login", json={"account": "pw_user", "password": "newpassword123"}).status_code == 200

    # Capture SSE broadcast when reaching 8 consecutive Shengjiao
    published: list[tuple[str, dict]] = []
    monkeypatch.setattr("app.game.broadcaster.publish", lambda ev, data: published.append((ev, data)))
    monkeypatch.setattr("app.game.roll_jiaobei", lambda: "shengjiao")
    for _ in range(8):
        assert test_client.post("/api/game/throw", json={"wish_text": "大吉大利"}, headers=headers).status_code == 200

    assert len(published) == 1
    assert published[0][0] == "high_streak"
    assert published[0][1]["streak"] == 8
    assert published[0][1]["display_name"] == "改密碼玩家"

    # Throw 1 xiaojiao and 1 yinjiao, then verify personal stats
    outcomes = iter(["xiaojiao", "yinjiao"])
    monkeypatch.setattr("app.game.roll_jiaobei", lambda: next(outcomes))
    assert test_client.post("/api/game/throw", json={}, headers=headers).status_code == 200
    assert test_client.post("/api/game/throw", json={}, headers=headers).status_code == 200

    hist = test_client.get("/api/game/history", headers=headers).json()
    assert hist["stats"] == {
        "total_throws": 10,
        "sheng_count": 8,
        "xiao_count": 1,
        "yin_count": 1,
    }

