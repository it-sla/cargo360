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


INQUIRY = {
    "inquiry_date": "2026-01-15",
    "direction": "EXPORT",
    "shipper_text": "Acme",
    "service": "DTD",
    "chargeable_kg": "100.00",
}
RATES = {"zone": "NORMAL", "af_per_kg": "3.00", "margin_per_kg": "1.00", "surcharges": []}


def quotes_of(client, headers, inquiry_id):
    return client.get(f"/api/v1/quotes?inquiry_id={inquiry_id}", headers=headers).json()["items"]


def test_inquiry_form_quotes_then_changes_the_rates(client, staff_h):
    r = client.post("/api/v1/inquiries", json={**INQUIRY, "quote": RATES}, headers=staff_h)
    assert r.status_code == 201, r.text
    url = f"/api/v1/inquiries/{r.json()['id']}"
    calc = {"term": "DTD", "chargeable_kg": "100.00", **RATES}
    preview = client.post("/api/v1/calc/us", json=calc, headers=staff_h).json()
    assert r.json()["offered_rate"] == preview["totals"]["per_kg"]
    detail = client.get(url, headers=staff_h).json()
    assert (detail["quote_inputs"]["af_per_kg"], detail["quote_inputs"]["term"]) == ("3.00", "DTD")

    # saving again without a change keeps one quote
    same = {"quote": {**RATES, "af_per_kg": "3"}, "remarks": "called"}
    assert client.patch(url, json=same, headers=staff_h).status_code == 200
    assert len(quotes_of(client, staff_h, detail["id"])) == 1

    # the airline raised AF and a lift gate is needed: new rate, old quote kept
    changed = {"quote": {**RATES, "af_per_kg": "3.40", "surcharges": ["lift_gate"]}}
    r = client.patch(url, json=changed, headers=staff_h)
    new, old = quotes_of(client, staff_h, detail["id"])
    assert r.json()["offered_rate"] == new["per_kg"] != old["per_kg"]
    assert old["per_kg"] == preview["totals"]["per_kg"]
    assert new["inputs"]["surcharges"] == ["lift_gate"]

    # a new weight is a new quote too, and a rate typed by hand wins
    typed = {"chargeable_kg": "120.00", "offered_rate": "9.99", **changed}
    assert client.patch(url, json=typed, headers=staff_h).json()["offered_rate"] == "9.99"
    assert quotes_of(client, staff_h, detail["id"])[0]["chargeable_kg"] == "120.00"


def test_inquiry_quote_needs_a_term_and_weight_and_an_open_inquiry(client, db, staff_h):
    db.commit()  # keep the test user when a refused save rolls back
    for over, field in (
        ({"service": "ATA"}, "service"),
        ({"chargeable_kg": None}, "chargeable_kg"),
    ):
        body = {**INQUIRY, **over, "quote": RATES}
        r = client.post("/api/v1/inquiries", json=body, headers=staff_h)
        assert r.status_code == 422 and r.json()["error"]["field"] == field
    # nothing is half-saved
    assert client.get("/api/v1/inquiries", headers=staff_h).json()["total"] == 0

    inquiry_id = client.post("/api/v1/inquiries", json=INQUIRY, headers=staff_h).json()["id"]
    url = f"/api/v1/inquiries/{inquiry_id}"
    client.post(f"{url}/won", headers=staff_h)
    r = client.patch(url, json={"remarks": "x", "quote": RATES}, headers=staff_h)
    assert r.status_code == 422
    assert client.get(url, headers=staff_h).json()["remarks"] is None


def test_calculator_quote_fills_the_inquiry_boxes(client, staff_h):
    line = {
        "pieces": 2,
        "length_cm": "60",
        "breadth_cm": "50",
        "height_cm": "40",
        "actual_kg": "15",
    }
    inquiry_id = client.post("/api/v1/inquiries", json=INQUIRY, headers=staff_h).json()["id"]
    url = f"/api/v1/inquiries/{inquiry_id}"

    def save(quote):
        body = {"quote": quote, "inquiry_id": inquiry_id}
        assert client.post("/api/v1/quotes", json=body, headers=staff_h).status_code == 201
        return client.get(url, headers=staff_h).json()

    sized = save({"term": "ATD", "dimensions": [line], "af_per_kg": "2.00"})
    assert (sized["service"], sized["chargeable_kg"], sized["pieces"]) == ("ATD", "40.00", 2)
    assert len(sized["dimensions"]) == 1
    # same weight typed by hand keeps the sizes; another weight replaces them
    assert save({"term": "ATD", "chargeable_kg": "40"})["dimensions"] is not None
    typed = save({"term": "ATD", "chargeable_kg": "55"})
    assert (typed["dimensions"], typed["chargeable_kg"]) == (None, "55.00")


def test_lane_takes_any_case_and_uses_the_one_saved_airport(client, db, staff_h, ids):
    db.commit()  # keep the test user when a refused save rolls back

    def save(destination, **over):
        quote = {**QUOTE, "destination": destination}
        body = {"quote": quote, "customer_name": "Acme", **over}
        return client.post("/api/v1/quotes", json=body, headers=staff_h)

    saved = save("jfk").json()
    assert saved["inputs"]["destination"] == "JFK"
    url = f"/api/v1/inquiries/{saved['inquiry_id']}"
    assert client.get(url, headers=staff_h).json()["destination_airport"]["code"] == "JFK"

    for wrong in ("JF", "JFKX", "J1K"):
        assert save(wrong).status_code == 422
    unknown = save("QQQ")  # never added silently, it may be a typing mistake
    assert unknown.status_code == 422 and unknown.json()["error"]["field"] == "destination"
    same = client.post("/api/v1/airports", json={"code": "jfk"}, headers=staff_h)
    assert same.status_code == 409

    # a quote without a lane leaves the inquiry's destination alone
    body = {"quote": QUOTE, "inquiry_id": saved["inquiry_id"]}
    assert client.post("/api/v1/quotes", json=body, headers=staff_h).status_code == 201
    assert client.get(url, headers=staff_h).json()["destination_airport"]["code"] == "JFK"

    # changing the destination on the inquiry form is a new quote for the new lane
    lax = client.get("/api/v1/airports?q=LAX", headers=staff_h).json()["items"][0]["id"]
    patch = {"destination_airport_id": lax, "quote": {"af_per_kg": "2.50", "margin_per_kg": "1.00"}}
    assert client.patch(url, json=patch, headers=staff_h).status_code == 200
    latest = quotes_of(client, staff_h, saved["inquiry_id"])[0]
    assert latest["inputs"]["destination"] == "LAX"
