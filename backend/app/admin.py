from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from .auth import get_current_user, is_user_admin
from .database import get_db
from .models import StreakRecord, User
from .schemas import AdminOverviewResponse, AdminStreakItem, AdminUserItem

router = APIRouter(prefix="/api/admin", tags=["admin"])


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not is_user_admin(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="僅限管理員存取")
    return user


@router.get("/overview", response_model=AdminOverviewResponse)
def get_admin_overview(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminOverviewResponse:
    max_streak_rows = (
        db.query(StreakRecord.user_id, func.max(StreakRecord.streak_count))
        .group_by(StreakRecord.user_id)
        .all()
    )
    max_by_user = {uid: (cnt or 0) for uid, cnt in max_streak_rows}

    users = db.query(User).order_by(User.created_at.desc()).limit(200).all()
    user_items = [
        AdminUserItem(
            id=u.id,
            display_name=u.display_name,
            email=u.email,
            is_guest=u.is_guest,
            current_streak=u.current_streak,
            best_streak=max(max_by_user.get(u.id, 0), u.current_streak),
            created_at=u.created_at,
        )
        for u in users
    ]
    user_items.sort(key=lambda item: (-item.best_streak, -item.current_streak, item.id))

    streak_rows = (
        db.query(StreakRecord, User)
        .join(User, StreakRecord.user_id == User.id)
        .order_by(StreakRecord.streak_count.desc(), StreakRecord.achieved_at.desc())
        .limit(200)
        .all()
    )
    streak_items = [
        AdminStreakItem(
            id=rec.id,
            user_id=u.id,
            display_name=u.display_name,
            is_guest=u.is_guest,
            streak_count=rec.streak_count,
            wish_text=rec.wish_text,
            ended_by=rec.ended_by,
            achieved_at=rec.achieved_at,
        )
        for rec, u in streak_rows
    ]

    return AdminOverviewResponse(users=user_items, streaks=streak_items)


@router.post("/users/{user_id}/reset-streak")
def reset_user_streak(
    user_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到該玩家")
    target.current_streak = 0
    db.commit()
    return {"status": "ok"}


@router.delete("/streaks/{record_id}")
def delete_streak_record(
    record_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    record = db.get(StreakRecord, record_id)
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到該筆連勝紀錄")
    db.delete(record)
    db.commit()
    return {"status": "ok"}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    if admin_user.id == user_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="無法刪除自己的管理員帳號")
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到該玩家")
    db.delete(target)
    db.commit()
    return {"status": "ok"}
