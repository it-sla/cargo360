from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Customer, Hawb, Inquiry
from tests.factories import make_hawb, make_masters


def test_merge_reassigns_hawbs_and_inquiries_and_deactivates(db: Session, client, admin_h):
    m = make_masters(db)
    dup = Customer(name="Bkrondis Rug Industries")
    db.add(dup)
    db.flush()
    db.add(make_hawb(m, customer_id=dup.id))
    db.add(
        Inquiry(
            inquiry_date=date(2026, 1, 5),
            direction="EXPORT",
            customer_id=dup.id,
            shipper_text="Bkrondis Rug Industries",
        )
    )
    db.commit()

    resp = client.post(
        f"/api/v1/customers/{m['customer'].id}/merge",
        json={"merge_id": dup.id},
        headers=admin_h,
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["hawbs_reassigned"] == 1
    assert body["inquiries_reassigned"] == 1
    assert body["kept"]["id"] == m["customer"].id
    assert body["merged"]["id"] == dup.id
    assert body["merged"]["is_active"] is False

    db.expire_all()
    hawb = db.get(Hawb, "ABC123")
    assert hawb.customer_id == m["customer"].id
    inquiry = db.scalar(select(Inquiry).where(Inquiry.shipper_text == "Bkrondis Rug Industries"))
    assert inquiry.customer_id == m["customer"].id
    merged = db.get(Customer, dup.id)
    assert merged.is_active is False


def test_merge_rejects_self_merge(db: Session, client, admin_h):
    m = make_masters(db)
    resp = client.post(
        f"/api/v1/customers/{m['customer'].id}/merge",
        json={"merge_id": m["customer"].id},
        headers=admin_h,
    )
    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "SAME_CUSTOMER"


def test_merge_404_on_unknown_customer(db: Session, client, admin_h):
    m = make_masters(db)
    resp = client.post(
        f"/api/v1/customers/{m['customer'].id}/merge",
        json={"merge_id": 999999},
        headers=admin_h,
    )
    assert resp.status_code == 404


def test_merge_forbidden_for_staff(db: Session, client, staff_h):
    m = make_masters(db)
    dup = Customer(name="Dup Co")
    db.add(dup)
    db.commit()
    resp = client.post(
        f"/api/v1/customers/{m['customer'].id}/merge",
        json={"merge_id": dup.id},
        headers=staff_h,
    )
    assert resp.status_code == 403


def test_summary_for_admin(db: Session, client, admin_h):
    m = make_masters(db)
    db.add(make_hawb(m))
    db.commit()

    resp = client.get(f"/api/v1/customers/{m['customer'].id}/summary", headers=admin_h)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["shipments"] == 1
    assert body["recent"][0]["hawb_no"] == "ABC123"


def test_summary_forbidden_for_staff(db: Session, client, staff_h):
    m = make_masters(db)
    resp = client.get(f"/api/v1/customers/{m['customer'].id}/summary", headers=staff_h)
    assert resp.status_code == 403


def test_summary_404_on_unknown_customer(db: Session, client, admin_h):
    resp = client.get("/api/v1/customers/999999/summary", headers=admin_h)
    assert resp.status_code == 404


def test_duplicate_candidates_finds_near_identical_names(db: Session, client, admin_h):
    db.add_all(
        [
            Customer(name="Brokdnis Rug Industries"),
            Customer(name="Brokndis Rugs Industries"),
            Customer(name="Totally Unrelated Co"),
        ]
    )
    db.commit()

    resp = client.get("/api/v1/customers/duplicate-candidates", headers=admin_h)
    assert resp.status_code == 200, resp.text
    names = {frozenset((p["a"]["name"], p["b"]["name"])) for p in resp.json()["pairs"]}
    assert frozenset(("Brokdnis Rug Industries", "Brokndis Rugs Industries")) in names
    assert not any("Totally Unrelated Co" in pair for pair in names)


def test_duplicate_candidates_forbidden_for_staff(db: Session, client, staff_h):
    resp = client.get("/api/v1/customers/duplicate-candidates", headers=staff_h)
    assert resp.status_code == 403


def test_duplicate_groups(db: Session, client, admin_h, staff_h):
    m = make_masters(db)
    names = [
        "Blue Harbour",
        "Blue Harbour Int'l",
        "Blue Harbour Int'l Industry",
        "Zanpur Carpet",
        "Chair 11 C/O Zanpur Carpet",
    ]
    rows = [Customer(name=n) for n in names]
    db.add_all(rows)
    db.flush()
    db.add(make_hawb(m, customer_id=rows[1].id))
    db.commit()

    url = "/api/v1/customers/duplicate-groups"
    out = client.get(url, headers=admin_h).json()
    (group,) = out["groups"]
    assert [c["name"] for c in group] == [names[1], names[0], names[2]]  # most shipments first
    assert group[0]["shipments"] == 1
    assert [sorted(c["name"] for c in pair) for pair in out["check"]] == [[names[4], names[3]]]
    assert client.get(url, headers=staff_h).status_code == 403
