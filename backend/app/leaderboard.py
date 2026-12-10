from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from .auth import get_optional_user
from .database import get_db
from .models import StreakRecord, User
from .schemas import LeaderboardEntry, LeaderboardPeriod, LeaderboardResponse

router = APIRouter(prefix="/api/leaderboard", tags=["leaderboard"])

TAIPEI_TZ = timezone(timedelta(hours=8))

PERIOD_LABELS: dict[LeaderboardPeriod, str] = {
    "daily": "每日排行榜",
    "weekly": "週排行榜",
    "all_time": "累積排行榜（歷史最高連勝）",
}


def normalize_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def get_period_start_utc(period: LeaderboardPeriod, now_utc: datetime | None = None) -> datetime | None:
    if period == "all_time":
        return None
    current_utc = now_utc or datetime.now(timezone.utc)
    now_taipei = current_utc.astimezone(TAIPEI_TZ)
    start_of_today = now_taipei.replace(hour=0, minute=0, second=0, microsecond=0)
    if period == "daily":
        return start_of_today.astimezone(timezone.utc)
    # Weekly: Monday 00:00:00 (Asia/Taipei)
    start_of_week = start_of_today - timedelta(days=start_of_today.weekday())
    return start_of_week.astimezone(timezone.utc)


@router.get("", response_model=LeaderboardResponse)
def get_leaderboard(
    period: LeaderboardPeriod = Query(default="daily"),
    limit: int = Query(default=20, ge=1, le=100),
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> LeaderboardResponse:
    period_start = get_period_start_utc(period)

    best_by_user: dict[int, tuple[User, int, bool, datetime]] = {}

    # 1. Completed streak records in period (exclude guests, hidden users, and hidden records)
    record_query = (
        db.query(StreakRecord, User)
        .join(User, StreakRecord.user_id == User.id)
        .filter(
            User.is_guest.is_(False),
            User.is_hidden.is_(False),
            StreakRecord.is_hidden.is_(False),
        )
    )
    if period_start is not None:
        record_query = record_query.filter(StreakRecord.achieved_at >= period_start)

    for record, user in record_query.all():
        achieved_at = normalize_utc(record.achieved_at)
        existing = best_by_user.get(user.id)
        if existing is None or record.streak_count > existing[1] or (
            record.streak_count == existing[1] and achieved_at < existing[3]
        ):
            best_by_user[user.id] = (user, record.streak_count, False, achieved_at)

    # 2. Active ongoing streaks updated within period (exclude guests and hidden users)
    active_query = db.query(User).filter(
        User.is_guest.is_(False),
        User.is_hidden.is_(False),
        User.current_streak > 0,
    )
    if period_start is not None:
        active_query = active_query.filter(User.current_streak_updated_at >= period_start)

    for user in active_query.all():
        updated_at = normalize_utc(user.current_streak_updated_at or user.created_at)
        existing = best_by_user.get(user.id)
        if existing is None or user.current_streak >= existing[1]:
            best_by_user[user.id] = (user, user.current_streak, True, updated_at)

    sorted_rows = sorted(
        best_by_user.values(),
        key=lambda item: (-item[1], item[3], item[0].id),
    )

    entries: list[LeaderboardEntry] = []
    my_rank: LeaderboardEntry | None = None

    for idx, (user, streak_val, is_active, achieved_at) in enumerate(sorted_rows, start=1):
        entry = LeaderboardEntry(
            rank=idx,
            user_id=user.id,
            display_name=user.display_name,
            avatar_url=user.avatar_url,
            is_guest=user.is_guest,
            best_streak=streak_val,
            is_active_streak=is_active,
            achieved_at=achieved_at,
        )
        if idx <= limit:
            entries.append(entry)
        if current_user is not None and user.id == current_user.id:
            my_rank = entry

    return LeaderboardResponse(
        period=period,
        period_label=PERIOD_LABELS[period],
        entries=entries,
        my_rank=my_rank,
    )
