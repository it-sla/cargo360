from datetime import date, timedelta

from sqlalchemy import select

from app.models import Airline
from tests.helpers import body, make_mawb, post

INQUIRY = {"inquiry_date": "2026-01-15", "direction": "EXPORT", "shipper_text": "Demo Shipper"}


def create(client, headers, **over):
    return client.post("/api/v1/inquiries", json={**INQUIRY, **over}, headers=headers)


def test_create_inquiry_starts_at_the_inquiry_stage(client, ids, staff_h):
    r = create(client, staff_h, customer_id=ids["customer"].id, ae_id=ids["ae"].id)
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["status"] == "INQUIRY" and out["lost_reason"] is None
    assert out["customer"] == {"id": ids["customer"].id, "name": "Demo Customer"}
    assert out["ae"] == {"id": ids["ae"].id, "initials": "AJ"}
    assert out["won_type"] == "LOCAL"


def test_create_inquiry_with_product_consignee_and_won_type(client, ids, staff_h):
    r = create(
        client,
        staff_h,
        product_id=ids["product"].id,
        consignee_text="Some Consignee LLC",
        won_type="NOMINATED",
    )
    assert r.status_code == 201, r.text
    out = r.json()
    assert out["product"] == {"id": ids["product"].id, "name": "TEA"}
    assert out["consignee_text"] == "Some Consignee LLC"
    assert out["won_type"] == "NOMINATED"


def test_create_inquiry_rejects_inactive_reference(client, ids, staff_h):
    r = create(client, staff_h, customer_id=999999)
    assert r.status_code == 422 and r.json()["error"]["code"] == "REFERENCE_INACTIVE"


def test_viewer_cannot_create_inquiry(client, viewer_h):
    r = create(client, viewer_h)
    assert r.status_code == 403


def test_list_filters_by_status_and_q(client, ids, staff_h):
    create(client, staff_h, shipper_text="Acme Freight")
    create(client, staff_h, shipper_text="Other Co")
    r = client.get("/api/v1/inquiries", params={"q": "Acme"}, headers=staff_h)
    assert r.status_code == 200
    items = r.json()["items"]
    assert len(items) == 1 and items[0]["shipper_text"] == "Acme Freight"


def test_patch_inquiry_editable_fields(client, ids, staff_h):
    inquiry_id = create(client, staff_h).json()["id"]
    r = client.patch(
        f"/api/v1/inquiries/{inquiry_id}", json={"remarks": "follow up"}, headers=staff_h
    )
    assert r.status_code == 200 and r.json()["remarks"] == "follow up"


def test_patch_cannot_set_status_directly(client, staff_h):
    inquiry_id = create(client, staff_h).json()["id"]
    r = client.patch(f"/api/v1/inquiries/{inquiry_id}", json={"status": "WON"}, headers=staff_h)
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_lost_requires_a_reason(client, staff_h):
    inquiry_id = create(client, staff_h).json()["id"]
    r = client.post(
        f"/api/v1/inquiries/{inquiry_id}/lost", json={"lost_reason": ""}, headers=staff_h
    )
    assert r.status_code == 422
    missing = client.post(f"/api/v1/inquiries/{inquiry_id}/lost", json={}, headers=staff_h)
    assert missing.status_code == 422


def test_lost_then_reopen(client, staff_h):
    inquiry_id = create(client, staff_h).json()["id"]
    lost = client.post(
        f"/api/v1/inquiries/{inquiry_id}/lost",
        json={"lost_reason": "Price too high"},
        headers=staff_h,
    )
    assert lost.status_code == 200
    assert lost.json()["status"] == "LOST" and lost.json()["lost_reason"] == "Price too high"

    reopened = client.post(f"/api/v1/inquiries/{inquiry_id}/reopen", headers=staff_h)
    assert reopened.status_code == 200
    assert reopened.json()["status"] == "PIPELINE" and reopened.json()["lost_reason"] is None


def test_reopen_on_a_linked_inquiry_is_409(client, ids, staff_h):
    make_mawb(client, staff_h)
    inquiry_id = create(client, staff_h).json()["id"]
    assert (
        post(client, staff_h, body(ids, "HAWB000001", "10", inquiry_id=inquiry_id)).status_code
        == 201
    )
    r = client.post(f"/api/v1/inquiries/{inquiry_id}/reopen", headers=staff_h)
    assert r.status_code == 409 and r.json()["error"]["code"] == "INQUIRY_ALREADY_LINKED"


def test_lost_on_a_linked_inquiry_is_409(client, ids, staff_h):
    make_mawb(client, staff_h)
    inquiry_id = create(client, staff_h).json()["id"]
    assert (
        post(client, staff_h, body(ids, "HAWB000001", "10", inquiry_id=inquiry_id)).status_code
        == 201
    )
    r = client.post(
        f"/api/v1/inquiries/{inquiry_id}/lost",
        json={"lost_reason": "changed mind"},
        headers=staff_h,
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "INQUIRY_ALREADY_LINKED"


def test_get_unknown_inquiry_is_404(client, staff_h):
    r = client.get("/api/v1/inquiries/999999", headers=staff_h)
    assert r.status_code == 404


LINE = {
    "pieces": 2,
    "length_cm": "60",
    "breadth_cm": "50",
    "height_cm": "40",
    "actual_kg": "30.00",
}


def move(client, headers, inquiry_id, step):
    return client.post(f"/api/v1/inquiries/{inquiry_id}/{step}", headers=headers)


def test_stage_moves(client, staff_h, viewer_h):
    later = create(client, staff_h).json()["id"]
    assert move(client, viewer_h, later, "won").status_code == 403
    assert move(client, staff_h, later, "pipeline").json()["status"] == "PIPELINE"
    assert move(client, staff_h, later, "pipeline").status_code == 422
    assert move(client, staff_h, later, "won").json()["status"] == "WON"
    assert move(client, staff_h, later, "won").status_code == 422

    same_day = create(client, staff_h).json()["id"]
    assert move(client, staff_h, same_day, "won").json()["status"] == "WON"
    # a win marked by mistake, with no HAWB yet, can be undone
    assert move(client, staff_h, same_day, "reopen").json()["status"] == "PIPELINE"

    lost = create(client, staff_h).json()["id"]
    client.post(f"/api/v1/inquiries/{lost}/lost", json={"lost_reason": "x"}, headers=staff_h)
    assert move(client, staff_h, lost, "won").status_code == 422
    assert move(client, staff_h, 999999, "won").status_code == 404


def test_won_needs_entry_until_the_hawb_is_saved(client, ids, staff_h):
    make_mawb(client, staff_h)
    won = create(client, staff_h, shipper_text="Acme").json()["id"]
    create(client, staff_h, shipper_text="Acme")
    move(client, staff_h, won, "won")

    def counts(**params):
        return client.get("/api/v1/inquiries/counts", params=params, headers=staff_h).json()

    def waiting():
        r = client.get("/api/v1/inquiries", params={"needs_entry": True}, headers=staff_h)
        return [i["id"] for i in r.json()["items"]]

    assert counts() == {"INQUIRY": 1, "PIPELINE": 0, "WON": 1, "LOST": 0, "needs_entry": 1}
    assert counts(q="nobody")["WON"] == 0
    assert waiting() == [won]
    r = post(client, staff_h, body(ids, "HAWB000001", "10", inquiry_id=won))
    assert r.status_code == 201, r.text
    assert counts()["WON"] == 1 and counts()["needs_entry"] == 0 and waiting() == []


def test_optional_shipment_details_set_the_weight(client, staff_h):
    r = create(
        client,
        staff_h,
        freight_term="PP",
        incoterm="DDP",
        consignee_postal="10001",
        dimensions=[LINE],
        chargeable_kg="1",
    )
    assert r.status_code == 201, r.text
    out = r.json()
    # 60 x 50 x 40 x 2 / 6000 = 40 kg volumetric beats 30 kg actual
    assert (out["chargeable_kg"], out["pieces"]) == ("40.00", 2)
    assert (out["incoterm"], out["consignee_postal"]) == ("DDP", "10001")
    assert out["dimensions"][0]["length_cm"] == "60"

    url = f"/api/v1/inquiries/{out['id']}"
    heavier = [{**LINE, "actual_kg": "55"}, LINE]
    changed = client.patch(url, json={"dimensions": heavier}, headers=staff_h).json()
    assert (changed["chargeable_kg"], changed["pieces"]) == ("85.00", 4)
    changed = client.patch(
        url, json={"dimensions": None, "chargeable_kg": "70", "freight_term": "FC"}, headers=staff_h
    ).json()
    assert changed["dimensions"] is None and changed["chargeable_kg"] == "70.00"
    assert changed["incoterm"] is None  # PP only

    for bad in (
        {"dimensions": []},
        {"dimensions": [{**LINE, "length_cm": "0"}]},
        {"consignee_postal": "!"},
        {"incoterm": "EXW"},
    ):
        assert create(client, staff_h, **bad).status_code == 422, bad


def test_detail_finds_saved_parties_by_exact_name(client, staff_h):
    party = client.post("/api/v1/parties", json={"name": "Acme Rugs"}, headers=staff_h).json()
    created = create(client, staff_h, shipper_text=" acme rugs ", consignee_text="Acme Rug")
    out = client.get(f"/api/v1/inquiries/{created.json()['id']}", headers=staff_h).json()
    assert out["shipper_party"] == {"id": party["id"], "name": "Acme Rugs"}
    assert out["consignee_party"] is None


def test_pipeline_board_groups_by_customer_with_days_waiting(client, ids, staff_h, viewer_h):
    def add(days, to_pipeline=True, **over):
        day = (date.today() - timedelta(days=days)).isoformat()
        inquiry = create(client, staff_h, inquiry_date=day, **over).json()
        assert inquiry["days_open"] == days
        if to_pipeline:
            move(client, staff_h, inquiry["id"], "pipeline")
        return inquiry["id"]

    add(7, shipper_text="Acme Rugs", chargeable_kg="100")
    add(8, shipper_text=" ACME rugs ", chargeable_kg="50.5")
    add(31, customer_id=ids["customer"].id)
    nobody = add(91)  # an old row may have no shipper
    client.patch(f"/api/v1/inquiries/{nobody}", json={"shipper_text": None}, headers=staff_h)
    add(0, to_pipeline=False, shipper_text="Acme Rugs")  # still a new inquiry
    won = add(1, shipper_text="Acme Rugs")
    move(client, staff_h, won, "won")
    assert (
        client.get(f"/api/v1/inquiries/{won}", headers=staff_h).json()["days_open"] is None
    )  # no longer waiting

    def board(**params):
        r = client.get("/api/v1/inquiries/pipeline", params=params, headers=staff_h)
        assert r.status_code == 200, r.text
        return r.json()

    out = board()
    assert out["total"] == 4 and out["chargeable_kg"] == "150.50"
    assert out["ages"] == {"d0_7": 1, "d8_30": 1, "d31_90": 1, "d90_plus": 1}
    groups = {g["customer"]: g for g in out["groups"]}
    assert set(groups) == {"Acme Rugs", "Demo Customer", None}
    acme = groups["Acme Rugs"]
    assert (acme["count"], acme["chargeable_kg"]) == (2, "150.50")
    assert (acme["newest_days"], acme["oldest_days"]) == (7, 8)
    assert [i["days_open"] for i in acme["inquiries"]] == [7, 8]

    old = board(age="d90_plus")
    assert old["total"] == 1 and old["ages"] == out["ages"]
    assert board(q="acme")["ages"]["d90_plus"] == 0
    assert board(q="nobody") == {
        "total": 0,
        "chargeable_kg": "0.00",
        "ages": {"d0_7": 0, "d8_30": 0, "d31_90": 0, "d90_plus": 0},
        "groups": [],
    }
    url = "/api/v1/inquiries/pipeline"
    assert client.get(url, params={"age": "x"}, headers=staff_h).status_code == 422
    assert client.get(url, headers=viewer_h).status_code == 403


def test_shipper_is_required_to_create(client, ids, staff_h):
    for blank in (None, "", "  "):
        assert create(client, staff_h, shipper_text=blank).status_code == 422
    only_customer = create(client, staff_h, shipper_text=None, customer_id=ids["customer"].id)
    assert only_customer.status_code == 201


def test_airline_is_optional_editable_and_shown_everywhere(client, db, staff_h):
    airline = db.scalar(select(Airline).where(Airline.is_active))
    out = create(client, staff_h, airline_id=airline.id).json()
    assert out["airline"]["iata_code"] == airline.iata_code
    url = f"/api/v1/inquiries/{out['id']}"
    assert client.get(url, headers=staff_h).json()["airline"]["id"] == airline.id
    listed = client.get("/api/v1/inquiries", headers=staff_h).json()["items"]
    assert listed[0]["airline"]["id"] == airline.id
    client.post(f"{url}/pipeline", headers=staff_h)
    board = client.get("/api/v1/inquiries/pipeline", headers=staff_h).json()
    assert board["groups"][0]["inquiries"][0]["airline"]["id"] == airline.id
    cleared = client.patch(url, json={"airline_id": None}, headers=staff_h)
    assert cleared.status_code == 200 and cleared.json()["airline"] is None
    bad = client.patch(url, json={"airline_id": 999999}, headers=staff_h)
    assert bad.status_code == 422 and bad.json()["error"]["code"] == "REFERENCE_INACTIVE"


def test_selling_preview_from_sizes_or_plain_kg(client, staff_h, viewer_h):
    url = "/api/v1/calc/selling"
    line = {
        "pieces": 2,
        "length_cm": "60",
        "breadth_cm": "50",
        "height_cm": "40",
        "actual_kg": "30",
    }
    sizes = client.post(url, json={"dimensions": [line], "selling_rate": "7.85"}, headers=staff_h)
    assert sizes.json() == {
        "actual_kg": "30.00",
        "volumetric_kg": "40.00",
        "chargeable_kg": "40.00",
        "selling_total": "314.00",
    }
    plain = client.post(url, json={"chargeable_kg": "300"}, headers=staff_h).json()
    assert plain["chargeable_kg"] == "300.00" and plain["selling_total"] is None
    assert client.post(url, json={"selling_rate": "7.85"}, headers=staff_h).status_code == 422
    assert client.post(url, json={"chargeable_kg": "1"}, headers=viewer_h).status_code == 403
