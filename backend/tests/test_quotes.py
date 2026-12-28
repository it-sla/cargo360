"""Saved calculator quotes (Q67)."""

QUOTE = {"term": "DTA", "chargeable_kg": "100.00", "af_per_kg": "2.50", "margin_per_kg": "1.00"}


def test_save_creates_inquiry_then_latest_quote_sets_offered_rate(client, staff_h):
    first = client.post(
        "/api/v1/quotes", json={"quote": QUOTE, "customer_name": "Acme"}, headers=staff_h
    )
    assert first.status_code == 201, first.text
    saved = first.json()
    assert (saved["country"], saved["customer_name"]) == ("US", "Acme")
    preview = client.post("/api/v1/calc/us", json=QUOTE, headers=staff_h).json()
    assert saved["total"] == preview["totals"]["total"]

    inquiry_url = f"/api/v1/inquiries/{saved['inquiry_id']}"
    inquiry = client.get(inquiry_url, headers=staff_h).json()
    assert (inquiry["shipper_text"], inquiry["service"], inquiry["status"]) == (
        "Acme",
        "DTA",
        "INQUIRY",
    )
    assert inquiry["offered_rate"] == saved["per_kg"]

    body = {"quote": {**QUOTE, "margin_per_kg": "2.00"}, "inquiry_id": saved["inquiry_id"]}
    second = client.post("/api/v1/quotes", json=body, headers=staff_h).json()
    assert client.get(inquiry_url, headers=staff_h).json()["offered_rate"] == second["per_kg"]

    found = client.get("/api/v1/quotes?q=acm", headers=staff_h).json()
    assert [q["id"] for q in found["items"]] == [second["id"], saved["id"]]
    assert client.get("/api/v1/quotes?q=nobody", headers=staff_h).json()["total"] == 0


def test_closed_inquiry_takes_no_quote(client, staff_h):
    body = {"quote": QUOTE, "customer_name": "Acme"}
    inquiry_id = client.post("/api/v1/quotes", json=body, headers=staff_h).json()["inquiry_id"]
    client.post(
        f"/api/v1/inquiries/{inquiry_id}/lost", json={"lost_reason": "price"}, headers=staff_h
    )
    res = client.post(
        "/api/v1/quotes", json={"quote": QUOTE, "inquiry_id": inquiry_id}, headers=staff_h
    )
    assert res.status_code == 422 and res.json()["error"]["field"] == "inquiry_id"


def test_needs_exactly_one_target_and_staff(client, staff_h, viewer_h):
    assert client.post("/api/v1/quotes", json={"quote": QUOTE}, headers=staff_h).status_code == 422
    body = {"quote": QUOTE, "customer_name": "Acme"}
    assert client.post("/api/v1/quotes", json=body, headers=viewer_h).status_code == 403


def test_quote_search_by_customer_and_typed_name(client, staff_h, ids):
    customers = client.get("/api/v1/customers?q=Mo%20Cu&active=true", headers=staff_h).json()
    assert ids["customer"].id in [row["id"] for row in customers["items"]]
    for name in ("Demo Customer", "Demo 100% Air", "Demo 1000 Air"):
        response = client.post(
            "/api/v1/quotes", json={"quote": QUOTE, "customer_name": name}, headers=staff_h
        )
        assert response.status_code == 201
    for query, expected in (("Mo Cu", "Demo Customer"), ("100%", "Demo 100% Air")):
        found = client.get("/api/v1/quotes", params={"q": query}, headers=staff_h).json()
        assert [row["customer_name"] for row in found["items"]] == [expected]
