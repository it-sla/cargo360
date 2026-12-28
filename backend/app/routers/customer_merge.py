import re
from difflib import SequenceMatcher

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.db import get_db, transaction
from app.deps import require_admin
from app.errors import AppError
from app.models import Customer, Hawb, Inquiry
from app.schemas.masters import (
    CustomerDuplicateCandidatesOut,
    CustomerDuplicateGroupsOut,
    CustomerDuplicatePair,
    CustomerMergeIn,
    CustomerMergeOut,
    CustomerNameRow,
    CustomerOut,
    CustomerSummaryHawb,
    CustomerSummaryOut,
)

router = APIRouter(prefix="/customers", tags=["customers"], dependencies=[Depends(require_admin)])

# Generic business words common across this dataset (carpet/rug exporters) that would otherwise
# make unrelated companies look similar — "Red Carpet" and "XY Carpet" aren't the same company
# just because they both say "Carpet". Stripped before comparing, same idea as the won_type
# normalisation elsewhere: compare on what's actually distinctive about the name.
_STOPWORDS = {
    "pvt",
    "ltd",
    "llc",
    "inc",
    "co",
    "company",
    "industries",
    "industry",
    "international",
    "worldwide",
    "handicraft",
    "handicrafts",
    "trade",
    "trading",
    "cargo",
    "export",
    "exports",
    "exporter",
    "exporters",
    "rug",
    "rugs",
    "carpet",
    "carpets",
    "craft",
    "crafts",
    "group",
    "studio",
    "udhyog",
    "services",
    "service",
    "and",
    "the",
    "p",
    "corp",
    "corporation",
}
_DUPLICATE_SCORE_THRESHOLD = 0.85


def _name_core(name: str) -> str:
    s = re.sub(r"c/o.*$", "", name.lower())
    s = re.sub(r"[^a-z0-9 ]", " ", s)
    tokens = [t for t in s.split() if t not in _STOPWORDS and len(t) > 1]
    return " ".join(tokens)


@router.get("/duplicate-candidates")
def duplicate_candidates(db: Session = Depends(get_db)) -> CustomerDuplicateCandidatesOut:
    """Likely-duplicate customer pairs for the merge tool to suggest (ADR-029 follow-up): two
    active customers whose names are near-identical once generic words (Carpet, Industries, Pvt
    Ltd, ...) are stripped out. A suggestion, not a fact — the admin still reviews each pair's
    shipment history before merging; nothing here merges or decides anything by itself."""
    customers = db.scalars(
        select(Customer).where(Customer.is_active.is_(True)).order_by(Customer.name)
    ).all()
    cores = [(c, _name_core(c.name)) for c in customers]
    cores = [(c, k) for c, k in cores if len(k) >= 3]

    pairs: list[CustomerDuplicatePair] = []
    for i in range(len(cores)):
        c1, k1 = cores[i]
        for c2, k2 in cores[i + 1 :]:
            score = SequenceMatcher(None, k1, k2).ratio()
            if score >= _DUPLICATE_SCORE_THRESHOLD:
                pairs.append(
                    CustomerDuplicatePair(
                        a=CustomerOut.model_validate(c1),
                        b=CustomerOut.model_validate(c2),
                        score=round(score, 2),
                    )
                )
    pairs.sort(key=lambda p: -p.score)
    return CustomerDuplicateCandidatesOut(pairs=pairs)


def _looks_alike(a: str, b: str) -> bool:
    """Looser than the core-name score: spacing and punctuation, one name inside the other
    (mostly `c/o` entries) or a near spelling of the whole name. Only ever "please check"."""
    x, y = (re.sub(r"[^a-z0-9]", "", s.lower()) for s in (a, b))
    inside = min(len(x), len(y)) >= 8 and (x in y or y in x)
    return x == y or inside or SequenceMatcher(None, x, y).ratio() >= _DUPLICATE_SCORE_THRESHOLD


@router.get("/duplicate-groups")
def duplicate_groups(db: Session = Depends(get_db)) -> CustomerDuplicateGroupsOut:
    """Spellings of one company collected into groups, plus looser "please check" pairs.
    Suggestions only: a chain of near names can pull in a different company, so the admin
    chooses what to merge."""
    counted = db.execute(
        select(Customer.id, Customer.name, func.count(Hawb.hawb_no))
        .outerjoin(Hawb, Hawb.customer_id == Customer.id)
        .where(Customer.is_active.is_(True))
        .group_by(Customer.id, Customer.name)
        .order_by(func.count(Hawb.hawb_no).desc(), Customer.name)
    ).all()
    rows = [CustomerNameRow(id=i, name=n, shipments=c) for i, n, c in counted]
    cores = [_name_core(r.name) for r in rows]
    root = list(range(len(rows)))

    def find(i: int) -> int:
        while root[i] != i:
            i = root[i]
        return i

    loose = []
    for i in range(len(rows)):
        for j in range(i + 1, len(rows)):
            a, b = cores[i], cores[j]
            if len(a) >= 3 and len(b) >= 3:
                if SequenceMatcher(None, a, b).ratio() >= _DUPLICATE_SCORE_THRESHOLD:
                    root[find(j)] = find(i)
                    continue
            if _looks_alike(rows[i].name, rows[j].name):
                loose.append((i, j))
    groups: dict[int, list[CustomerNameRow]] = {}
    for i, row in enumerate(rows):
        groups.setdefault(find(i), []).append(row)
    return CustomerDuplicateGroupsOut(
        groups=[g for g in groups.values() if len(g) > 1],
        check=[[rows[i], rows[j]] for i, j in loose if find(i) != find(j)],
    )


@router.get("/{customer_id}/summary")
def customer_summary(customer_id: int, db: Session = Depends(get_db)) -> CustomerSummaryOut:
    """Just enough shipment history for the merge tool's side-by-side review (ADR-029) — ADMIN
    has no general Shipments access (ADR-023's per-role lanes), so this is deliberately narrow:
    a count and the 5 most recent HAWBs, not the full `/hawbs` list STAFF gets."""
    if db.get(Customer, customer_id) is None:
        raise AppError(404, "NOT_FOUND", f"customer {customer_id} not found")
    shipments = db.scalar(
        select(func.count()).select_from(Hawb).where(Hawb.customer_id == customer_id)
    )
    recent = db.scalars(
        select(Hawb)
        .where(Hawb.customer_id == customer_id)
        .order_by(Hawb.booking_date.desc())
        .limit(5)
    ).all()
    return CustomerSummaryOut(
        shipments=shipments or 0,
        recent=[CustomerSummaryHawb.model_validate(h) for h in recent],
    )


@router.post("/{keep_id}/merge")
def merge_customers(
    keep_id: int, body: CustomerMergeIn, db: Session = Depends(get_db)
) -> CustomerMergeOut:
    """Fold a duplicate customer record into another (ADR-029): every HAWB/inquiry pointing at
    `merge_id` is reassigned to `keep_id`, then `merge_id` is deactivated — never deleted, so
    its own history stays auditable. ADMIN only; the admin picks which record to keep after
    reviewing both, nothing here guesses which name is canonical."""
    if keep_id == body.merge_id:
        raise AppError(422, "SAME_CUSTOMER", "Cannot merge a customer into itself", "merge_id")
    keep = db.get(Customer, keep_id)
    merge = db.get(Customer, body.merge_id)
    if keep is None:
        raise AppError(404, "NOT_FOUND", f"customer {keep_id} not found")
    if merge is None:
        raise AppError(404, "NOT_FOUND", f"customer {body.merge_id} not found")

    with transaction(db):
        hawbs_reassigned = db.execute(
            update(Hawb).where(Hawb.customer_id == merge.id).values(customer_id=keep.id)
        ).rowcount
        inquiries_reassigned = db.execute(
            update(Inquiry).where(Inquiry.customer_id == merge.id).values(customer_id=keep.id)
        ).rowcount
        merge.is_active = False

    return CustomerMergeOut(
        kept=CustomerOut.model_validate(keep),
        merged=CustomerOut.model_validate(merge),
        hawbs_reassigned=hawbs_reassigned,
        inquiries_reassigned=inquiries_reassigned,
    )
