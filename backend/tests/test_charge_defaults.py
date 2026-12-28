URL = "/api/v1/charge-defaults"
ZERO_BODY = {
    "pu_rate_per_kg": "0",
    "pu_min": "0.00",
    "tc_rate_per_kg": "0",
    "tc_min": "0.00",
    "c16": "0.00",
    "c79": "0.00",
    "c90": "0.00",
}


def test_list_returns_all_four_seeded_services(client, viewer_h):
    r = client.get(URL, headers=viewer_h)
    assert r.status_code == 200, r.text
    rows = r.json()
    assert {row["service"] for row in rows} == {"DTD", "DTA", "ATD", "ATA"}
    # Seeded with the real 02-business-rules.md §5.1 values, not zero.
    dtd = next(row for row in rows if row["service"] == "DTD")
    assert dtd["pu_rate_per_kg"] == "0.0900"
    assert dtd["pu_min"] == "25.00"
    assert dtd["tc_rate_per_kg"] == "0.0600"
    assert dtd["tc_min"] == "15.00"
    assert dtd["c16"] == "5.00" and dtd["c79"] == "15.00" and dtd["c90"] == "25.00"
    atd = next(row for row in rows if row["service"] == "ATD")
    assert atd["pu_rate_per_kg"] == "0.0000" and atd["pu_min"] == "0.00"
    assert atd["tc_rate_per_kg"] == "0.0600" and atd["tc_min"] == "15.00"
    assert atd["c16"] == "5.00" and atd["c79"] == "0.00" and atd["c90"] == "0.00"


def test_admin_can_update_and_reread(client, admin_h):
    body = {
        "pu_rate_per_kg": "0.10",
        "pu_min": "30.00",
        "tc_rate_per_kg": "0.07",
        "tc_min": "20.00",
        "c16": "6.00",
        "c79": "16.00",
        "c90": "26.00",
    }
    r = client.put(f"{URL}/DTD", json=body, headers=admin_h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["service"] == "DTD"
    assert out["pu_rate_per_kg"] == "0.1000"
    assert out["tc_rate_per_kg"] == "0.0700"
    rate_fields = {"pu_rate_per_kg", "tc_rate_per_kg"}
    assert {k: out[k] for k in body if k not in rate_fields} == {
        k: v for k, v in body.items() if k not in rate_fields
    }

    rows = client.get(URL, headers=admin_h).json()
    dtd = next(row for row in rows if row["service"] == "DTD")
    assert dtd["c16"] == "6.00"


def test_staff_and_viewer_cannot_write(client, staff_h, viewer_h):
    assert client.put(f"{URL}/DTD", json=ZERO_BODY, headers=staff_h).status_code == 403
    assert client.put(f"{URL}/DTD", json=ZERO_BODY, headers=viewer_h).status_code == 403


def test_staff_and_viewer_can_read(client, staff_h, viewer_h):
    assert client.get(URL, headers=staff_h).status_code == 200
    assert client.get(URL, headers=viewer_h).status_code == 200


def test_unknown_service_is_422(client, admin_h):
    r = client.put(f"{URL}/XXX", json=ZERO_BODY, headers=admin_h)
    assert r.status_code == 422


def test_requires_a_token(client):
    assert client.get(URL).status_code == 401


def test_negative_charge_is_422(client, admin_h):
    body = {**ZERO_BODY, "c16": "-1.00"}
    r = client.put(f"{URL}/ATD", json=body, headers=admin_h)
    assert r.status_code == 422


def test_negative_rate_is_422(client, admin_h):
    body = {**ZERO_BODY, "pu_rate_per_kg": "-0.01"}
    r = client.put(f"{URL}/ATD", json=body, headers=admin_h)
    assert r.status_code == 422
