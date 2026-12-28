from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db, transaction
from app.deps import require_admin
from app.errors import AppError
from app.models import User
from app.schemas.common import Page, PageParams, paginate
from app.schemas.user import UserCreate, UserOut, UserPatch
from app.security import hash_password

router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(require_admin)])


@router.get("")
def list_users(params: PageParams = Depends(), db: Session = Depends(get_db)) -> Page[UserOut]:
    rows, total = paginate(db, select(User).order_by(User.username), params)
    return Page(items=rows, total=total, page=params.page, page_size=params.page_size)


@router.post("", status_code=201)
def create_user(body: UserCreate, db: Session = Depends(get_db)) -> UserOut:
    user = User(
        username=body.username,
        full_name=body.full_name,
        role=body.role,
        password_hash=hash_password(body.password),
    )
    with transaction(db, table="users"):
        db.add(user)
        db.flush()
    return user


@router.patch("/{user_id}")
def patch_user(user_id: int, body: UserPatch, db: Session = Depends(get_db)) -> UserOut:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(404, "NOT_FOUND", f"User {user_id} not found")
    changes = body.model_dump(exclude_unset=True)
    with transaction(db, table="users"):
        if "password" in changes:
            user.password_hash = hash_password(changes.pop("password"))
        for name, value in changes.items():
            setattr(user, name, value)
    return user
