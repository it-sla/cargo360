from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db, transaction
from app.deps import require_admin
from app.errors import AppError
from app.models import Setting
from app.schemas.setting import SettingOut, SettingPatch

router = APIRouter(prefix="/settings", tags=["settings"], dependencies=[Depends(require_admin)])

# Seeded keys, no others (03-data-model.md §3.12).
ALLOWED_KEYS = {"margin_floor_pct", "origin_airport_code", "timezone"}


@router.get("")
def list_settings(db: Session = Depends(get_db)) -> list[SettingOut]:
    return list(db.scalars(select(Setting).order_by(Setting.key)))


@router.patch("/{key}")
def patch_setting(key: str, body: SettingPatch, db: Session = Depends(get_db)) -> SettingOut:
    if key not in ALLOWED_KEYS:
        raise AppError(404, "NOT_FOUND", f"Unknown setting key '{key}'", "key")
    setting = db.get(Setting, key)
    if setting is None:
        raise AppError(404, "NOT_FOUND", f"Setting '{key}' does not exist", "key")
    with transaction(db):
        setting.value = body.value
    return setting
