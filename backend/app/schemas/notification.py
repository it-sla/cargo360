from pydantic import BaseModel, Field


class NotificationOut(BaseModel):
    key: str
    code: str
    category: str
    severity: str
    title: str
    link: str
    seen: bool


class NotificationsOut(BaseModel):
    items: list[NotificationOut]
    unread_count: int
    categories: list[str]


class SeenIn(BaseModel):
    keys: list[str] = Field(min_length=1, max_length=200)


class SnoozeIn(BaseModel):
    key: str = Field(min_length=1, max_length=120)
    days: int | None = Field(default=None, ge=1, le=365)  # null = dismiss
