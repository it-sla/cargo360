"""VIEWER bell notifications (ADR-025): derived from the existing insight rules plus customer
gainer/decliner rules; only per-user read/snooze/dismiss state is stored."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.models import NotificationState, User
from app.services import insights as insights_svc
from app.services import reports
from app.services.hawb_service import today_local

CATEGORY = {
    "CUSTOMER_AT_RISK": "Customer",
    "CUSTOMER_DECLINING": "Customer",
    "CUSTOMER_GROWING": "Customer",
    "TARGET_PACE": "Targets",
    "WEIGHT_TARGET_PACE": "Targets",
}  # every other insight code is "Shipments"

# Customer movers: last 30 days vs the 30 days before, at least 30% change and at least $1,000
# in the compare period (developer decision, ADR-025). Top 5 of each direction.
WINDOW_DAYS = 30
MIN_CHANGE_PCT = Decimal("30")
MIN_PREV_REVENUE = Decimal("1000")
PER_DIRECTION = 5


def _usd(value: str) -> str:
    return f"${Decimal(value):,.0f}"


def _customer_items(db: Session, month: str) -> list[dict]:
    today = today_local()
    f = reports.ReportFilters(
        date_from=today - timedelta(days=WINDOW_DAYS - 1), date_to=today, compare="pop"
    )
    movers = reports.customer_movers(db, f)
    items = []
    for code, rows, word, severity in (
        ("CUSTOMER_DECLINING", movers["decliners"], "down", "warning"),
        ("CUSTOMER_GROWING", movers["gainers"], "up", "info"),
    ):
        kept = [
            r
            for r in rows
            if r["growth_pct"] is not None
            and abs(Decimal(r["growth_pct"])) >= MIN_CHANGE_PCT
            and Decimal(r["prev_revenue"]) >= MIN_PREV_REVENUE
        ]
        for r in kept[:PER_DIRECTION]:
            pct = abs(Decimal(r["growth_pct"]))
            items.append(
                {
                    "key": f"{code}:{r['customer_id']}:{month}",
                    "code": code,
                    "severity": severity,
                    "title": (
                        f"{r['label']}: revenue {word} {pct:.0f}% "
                        f"({_usd(r['prev_revenue'])} → {_usd(r['cur_revenue'])}, "
                        f"last {WINDOW_DAYS} days)"
                    ),
                    "link": f"/dashboard/customers?customer_id={r['customer_id']}",
                }
            )
    return items


def _insight_items(db: Session, month: str) -> list[dict]:
    items = []
    for card in insights_svc.get_insights(db):
        scope = card["link"].split("lane=")[1] if "lane=" in card["link"] else ""
        items.append(
            {
                "key": f"{card['code']}:{scope}:{month}",
                "code": card["code"],
                "severity": card["severity"],
                "title": card["title"],
                "link": card["link"],
            }
        )
    return items


def list_notifications(db: Session, user: User, category: str | None = None) -> dict:
    month = today_local().strftime("%Y-%m")
    raw = _customer_items(db, month) + _insight_items(db, month)
    states = {
        s.item_key: s
        for s in db.scalars(select(NotificationState).where(NotificationState.user_id == user.id))
    }
    now = datetime.now(timezone.utc)
    items = []
    for item in raw:
        state = states.get(item["key"])
        if state and (state.dismissed_at or (state.snoozed_until and state.snoozed_until > now)):
            continue
        items.append(
            {
                **item,
                "category": CATEGORY.get(item["code"], "Shipments"),
                "seen": bool(state and state.seen_at),
            }
        )
    categories = sorted({i["category"] for i in items})
    if category:
        items = [i for i in items if i["category"] == category]
    return {
        "items": items,
        "unread_count": sum(1 for i in items if not i["seen"]),
        "categories": categories,
    }


def _upsert(db: Session, user: User, keys: list[str], **values) -> None:
    for key in keys:
        stmt = insert(NotificationState).values(user_id=user.id, item_key=key, **values)
        db.execute(stmt.on_conflict_do_update(index_elements=["user_id", "item_key"], set_=values))
    db.commit()


def mark_seen(db: Session, user: User, keys: list[str]) -> None:
    _upsert(db, user, keys, seen_at=datetime.now(timezone.utc))


def mark_all_seen(db: Session, user: User) -> None:
    keys = [i["key"] for i in list_notifications(db, user)["items"] if not i["seen"]]
    if keys:
        mark_seen(db, user, keys)


def snooze(db: Session, user: User, key: str, days: int | None) -> None:
    if days is None:
        _upsert(db, user, [key], dismissed_at=datetime.now(timezone.utc))
    else:
        _upsert(db, user, [key], snoozed_until=datetime.now(timezone.utc) + timedelta(days=days))
