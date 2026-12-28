from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.schemas.common import ORMModel

Role = Literal["ADMIN", "STAFF", "VIEWER"]
Username = Annotated[
    str, StringConstraints(strip_whitespace=True, to_lower=True, min_length=1, max_length=50)
]
FullName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
# bcrypt only uses the first 72 bytes, so longer passwords are rejected instead of truncated.
Password = Annotated[str, Field(min_length=8, max_length=72)]


class UserOut(ORMModel):
    id: int
    username: str
    full_name: str
    role: Role
    is_active: bool


class LoginIn(BaseModel):
    username: Username
    password: str


class LoginOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreate(BaseModel):
    username: Username
    full_name: FullName
    role: Role
    password: Password


class UserPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: FullName = None
    role: Role = None
    is_active: bool = None
    password: Password = None
