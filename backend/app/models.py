from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    """Player account (either Google-authenticated or guest)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    google_sub: Mapped[str | None] = mapped_column(String(128), unique=True, nullable=True, index=True)
    github_id: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True, index=True)
    discord_id: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True, index=True)
    username: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True, index=True)
    password_hash: Mapped[str | None] = mapped_column(String(256), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_guest: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    display_name: Mapped[str] = mapped_column(String(64), nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    current_streak: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    current_wish: Mapped[str | None] = mapped_column(String(200), nullable=True)
    current_streak_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    streak_records: Mapped[list["StreakRecord"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    throw_logs: Mapped[list["ThrowLog"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class StreakRecord(Base):
    """Completed consecutive Shengjiao streak recorded when a run ends."""

    __tablename__ = "streak_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    streak_count: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    wish_text: Mapped[str | None] = mapped_column(String(200), nullable=True)
    ended_by: Mapped[str] = mapped_column(String(16), nullable=False)  # xiaojiao | yinjiao
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    achieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)

    user: Mapped["User"] = relationship(back_populates="streak_records")


class ThrowLog(Base):
    """Individual throw audit log for personal history."""

    __tablename__ = "throw_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    result: Mapped[str] = mapped_column(String(16), nullable=False)  # shengjiao | xiaojiao | yinjiao
    streak_after: Mapped[int] = mapped_column(Integer, nullable=False)
    wish_text: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)

    user: Mapped["User"] = relationship(back_populates="throw_logs")
