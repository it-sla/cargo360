from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db import get_db, transaction
from app.deps import require_writer
from app.errors import AppError
from app.models import AccountExecutive, Airline, Airport, Customer, Party, Product, User
from app.schemas import masters as s
from app.schemas.common import Page, PageParams, paginate


@dataclass(frozen=True)
class Master:
    path: str
    model: type
    create: type[BaseModel]
    patch: type[BaseModel]
    out: type[BaseModel]
    search: tuple[str, ...]
    order_by: str
    check: Callable[[Session, dict], None] | None = None


def _check_account_executive(db: Session, data: dict) -> None:
    user_id = data.get("user_id")
    if user_id is not None:
        user = db.get(User, user_id)
        if user is None or not user.is_active:
            raise AppError(422, "REFERENCE_INACTIVE", "User is missing or inactive", "user_id")


MASTERS = [
    Master(
        "airlines",
        Airline,
        s.AirlineIn,
        s.AirlinePatch,
        s.AirlineOut,
        ("iata_code", "name"),
        "iata_code",
    ),
    Master(
        "airports", Airport, s.AirportIn, s.AirportPatch, s.AirportOut, ("code", "city"), "code"
    ),
    Master("products", Product, s.ProductIn, s.ProductPatch, s.ProductOut, ("name",), "name"),
    Master("customers", Customer, s.CustomerIn, s.CustomerPatch, s.CustomerOut, ("name",), "name"),
    Master("parties", Party, s.PartyIn, s.PartyPatch, s.PartyOut, ("name",), "name"),
    Master(
        "account-executives",
        AccountExecutive,
        s.AccountExecutiveIn,
        s.AccountExecutivePatch,
        s.AccountExecutiveOut,
        ("initials", "full_name"),
        "initials",
        _check_account_executive,
    ),
]


def build_router(m: Master) -> APIRouter:
    router = APIRouter(prefix=f"/{m.path}", tags=[m.path], dependencies=[Depends(require_writer)])
    table = m.model.__tablename__
    Create, Patch, Out = m.create, m.patch, m.out

    @router.get("")
    def list_items(
        q: str | None = None,
        id: int | None = None,
        active: Literal["true", "false", "all"] = "true",
        params: PageParams = Depends(),
        db: Session = Depends(get_db),
    ) -> Page[Out]:
        stmt = select(m.model).order_by(getattr(m.model, m.order_by), m.model.id)
        if q:
            stmt = stmt.where(
                or_(*(getattr(m.model, c).icontains(q, autoescape=True) for c in m.search))
            )
        if id is not None:
            stmt = stmt.where(m.model.id == id)
        if active != "all":
            stmt = stmt.where(m.model.is_active.is_(active == "true"))
        rows, total = paginate(db, stmt, params)
        return Page(items=rows, total=total, page=params.page, page_size=params.page_size)

    @router.post("", status_code=201, dependencies=[Depends(require_writer)])
    def create_item(body: Create, db: Session = Depends(get_db)) -> Out:
        data = body.model_dump()
        if m.check:
            m.check(db, data)
        item = m.model(**data)
        with transaction(db, table=table):
            db.add(item)
            db.flush()
        return item

    @router.patch("/{item_id}", dependencies=[Depends(require_writer)])
    def patch_item(item_id: int, body: Patch, db: Session = Depends(get_db)) -> Out:
        item = db.get(m.model, item_id)
        if item is None:
            raise AppError(404, "NOT_FOUND", f"{m.path} {item_id} not found")
        changes = body.model_dump(exclude_unset=True)
        if m.check:
            m.check(db, changes)
        with transaction(db, table=table):
            for name, value in changes.items():
                setattr(item, name, value)
        return item

    return router


routers = [build_router(m) for m in MASTERS]
