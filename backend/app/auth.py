import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from jose import JWTError, jwt
from sqlalchemy import func
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import StreakRecord, User
from .schemas import AuthResponse, GoogleLoginRequest, GuestLoginRequest, UpdateNameRequest, UserPublic

router = APIRouter(prefix="/api/auth", tags=["auth"])
security = HTTPBearer(auto_error=False)


def create_access_token(user_id: int) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    payload = {"sub": str(user_id), "exp": expire}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def get_user_best_streak(db: Session, user: User) -> int:
    recorded_max = db.query(func.max(StreakRecord.streak_count)).filter(StreakRecord.user_id == user.id).scalar() or 0
    return max(recorded_max, user.current_streak)


def is_user_admin(user: User) -> bool:
    return bool(not user.is_guest and user.email and user.email.lower() in settings.admin_email_set)


def to_user_public(db: Session, user: User) -> UserPublic:
    return UserPublic(
        id=user.id,
        display_name=user.display_name,
        is_guest=user.is_guest,
        is_admin=is_user_admin(user),
        avatar_url=user.avatar_url,
        current_streak=user.current_streak,
        best_streak=get_user_best_streak(db, user),
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    if not credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="請先登入或使用訪客模式")

    try:
        payload = jwt.decode(credentials.credentials, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        user_id = int(payload.get("sub", ""))
    except (JWTError, ValueError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="登入憑證無效或已過期")

    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="找不到使用者")
    return user


def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security),
    db: Session = Depends(get_db),
) -> User | None:
    if not credentials:
        return None
    try:
        payload = jwt.decode(credentials.credentials, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        user_id = int(payload.get("sub", ""))
    except (JWTError, ValueError):
        return None
    return db.get(User, user_id)


@router.post("/guest", response_model=AuthResponse)
def guest_login(body: GuestLoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    name = body.display_name.strip()
    if not name:
        name = f"虔誠香客 #{secrets.randbelow(9000) + 1000}"

    user = User(display_name=name, is_guest=True)
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user=to_user_public(db, user))


@router.post("/google", response_model=AuthResponse)
def google_login(body: GoogleLoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    if not settings.google_client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="後端尚未設定 GOOGLE_CLIENT_ID，請先使用訪客模式或完成 Google OAuth 設定",
        )

    try:
        id_info = google_id_token.verify_oauth2_token(
            body.credential,
            google_requests.Request(),
            settings.google_client_id,
        )
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google 登入驗證失敗")

    google_sub = id_info.get("sub")
    if not google_sub:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="無效的 Google 帳號資訊")

    display_name = (id_info.get("name") or id_info.get("email") or "Google 香客")[:64]
    email = (id_info.get("email") or "").strip().lower() or None
    avatar_url = id_info.get("picture")

    user = db.query(User).filter(User.google_sub == google_sub).first()
    if not user:
        user = User(
            google_sub=google_sub,
            email=email,
            is_guest=False,
            display_name=display_name,
            avatar_url=avatar_url,
        )
        db.add(user)
    else:
        user.display_name = display_name
        user.email = email
        user.avatar_url = avatar_url

    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user=to_user_public(db, user))


@router.get("/me", response_model=UserPublic)
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserPublic:
    return to_user_public(db, user)


@router.patch("/me", response_model=UserPublic)
def update_my_name(
    body: UpdateNameRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPublic:
    new_name = body.display_name.strip()
    if not new_name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="暱稱不能為空白")
    user.display_name = new_name[:32]
    db.commit()
    db.refresh(user)
    return to_user_public(db, user)
