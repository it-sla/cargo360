from pydantic import BaseModel

from app.schemas.common import ORMModel


class SettingOut(ORMModel):
    key: str
    value: str


class SettingPatch(BaseModel):
    value: str
