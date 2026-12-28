from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.errors import AppError
from app.models import User
from app.schemas.user import LoginIn, LoginOut, UserOut
from app.security import create_access_token, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)) -> LoginOut:
    user = db.scalar(select(User).where(User.username == body.username))
    if user is None or not user.is_active or not verify_password(body.password, user.password_hash):
        raise AppError(401, "UNAUTHORIZED", "Invalid username or password")
    return LoginOut(access_token=create_access_token(user.id, user.role), user=user)


@router.get("/me")
def me(user: User = Depends(get_current_user)) -> UserOut:
    return user
