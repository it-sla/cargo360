from sqlalchemy.orm import Session

from app.models import Setting


def get_setting(db: Session, key: str, default: str | None = None) -> str | None:
    setting = db.get(Setting, key)
    return setting.value if setting else default
