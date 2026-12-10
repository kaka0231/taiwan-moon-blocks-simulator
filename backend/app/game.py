import secrets
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .auth import get_current_user, get_user_best_streak
from .database import get_db
from .models import StreakRecord, ThrowLog, User
from .schemas import GameHistoryResponse, StreakRecordItem, ThrowLogItem, ThrowOutcome, ThrowRequest, ThrowResponse

router = APIRouter(prefix="/api/game", tags=["game"])

THROW_COOLDOWN_SECONDS = 0.8
_last_throw_monotonic: dict[int, float] = {}

OUTCOME_METADATA: dict[ThrowOutcome, tuple[str, str]] = {
    "shengjiao": ("聖筊", "神明應允！一平一凸，吉兆連連，連續聖筊 +1！"),
    "xiaojiao": ("笑筊", "神明微笑不語（兩平朝上），請釐清心意後再誠心擲筊。本輪連勝結算。"),
    "yinjiao": ("陰筊", "神明暫不應允（兩凸朝上），事有保留或時機未到。本輪連勝結算。"),
}


def roll_jiaobei() -> ThrowOutcome:
    """Server-authoritative Jiaobei RNG: 50% Shengjiao, 25% Xiaojiao, 25% Yinjiao."""
    roll = secrets.randbelow(4)
    if roll < 2:
        return "shengjiao"
    if roll == 2:
        return "xiaojiao"
    return "yinjiao"


@router.post("/throw", response_model=ThrowResponse)
def throw_jiaobei(
    body: ThrowRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ThrowResponse:
    if THROW_COOLDOWN_SECONDS > 0:
        now_mono = time.monotonic()
        last_mono = _last_throw_monotonic.get(user.id)
        if last_mono is not None and (now_mono - last_mono) < THROW_COOLDOWN_SECONDS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="擲筊太快囉，請誠心稍候再擲！",
            )
        _last_throw_monotonic[user.id] = now_mono

    now = datetime.now(timezone.utc)
    wish = body.wish_text.strip() if body.wish_text else None
    if wish:
        user.current_wish = wish
    effective_wish = wish or user.current_wish

    previous_best = get_user_best_streak(db, user)
    outcome = roll_jiaobei()
    ended_streak: int | None = None
    is_new_best = False

    if outcome == "shengjiao":
        user.current_streak += 1
        user.current_streak_updated_at = now
        if user.current_streak > previous_best:
            is_new_best = True
    else:
        if user.current_streak > 0:
            ended_streak = user.current_streak
            db.add(
                StreakRecord(
                    user_id=user.id,
                    streak_count=user.current_streak,
                    wish_text=effective_wish,
                    ended_by=outcome,
                    achieved_at=now,
                )
            )
        user.current_streak = 0
        user.current_streak_updated_at = now

    db.add(
        ThrowLog(
            user_id=user.id,
            result=outcome,
            streak_after=user.current_streak,
            wish_text=effective_wish,
            created_at=now,
        )
    )
    db.commit()
    db.refresh(user)

    label, meaning = OUTCOME_METADATA[outcome]
    best_streak = get_user_best_streak(db, user)

    return ThrowResponse(
        result=outcome,
        result_label=label,
        meaning=meaning,
        current_streak=user.current_streak,
        ended_streak=ended_streak,
        is_new_personal_best=is_new_best,
        best_streak=best_streak,
        wish_text=effective_wish,
        created_at=now,
    )


@router.get("/history", response_model=GameHistoryResponse)
def get_game_history(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GameHistoryResponse:
    recent_throws = (
        db.query(ThrowLog)
        .filter(ThrowLog.user_id == user.id)
        .order_by(ThrowLog.created_at.desc(), ThrowLog.id.desc())
        .limit(20)
        .all()
    )
    top_streaks = (
        db.query(StreakRecord)
        .filter(StreakRecord.user_id == user.id)
        .order_by(StreakRecord.streak_count.desc(), StreakRecord.achieved_at.desc())
        .limit(10)
        .all()
    )
    return GameHistoryResponse(
        recent_throws=[ThrowLogItem.model_validate(item) for item in recent_throws],
        top_streaks=[StreakRecordItem.model_validate(item) for item in top_streaks],
    )
