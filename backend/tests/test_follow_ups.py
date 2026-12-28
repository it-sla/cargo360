"""ADR-042: Admin → Analyst follow-ups."""

URL = "/api/v1/follow-ups"


def test_add_list_note_and_resolve(client, admin_h):
    r = client.post(
        URL, json={"hawb_no": " 5000000002 ", "issue": "Fuel is the MAWB cost"}, headers=admin_h
    )
    assert r.status_code == 201, r.text
    item = r.json()
    assert (item["hawb_no"], item["note"], item["resolved_at"]) == ("5000000002", None, None)

    r = client.patch(f"{URL}/{item['id']}", json={"note": "She confirmed"}, headers=admin_h)
    assert r.json()["note"] == "She confirmed"
    assert [i["id"] for i in client.get(URL, headers=admin_h).json()] == [item["id"]]

    r = client.post(f"{URL}/{item['id']}/resolve", headers=admin_h)
    assert r.json()["resolved_at"] is not None
    assert client.get(URL, headers=admin_h).json() == []
    resolved = client.get(URL, params={"resolved": True}, headers=admin_h).json()
    assert [i["note"] for i in resolved] == ["She confirmed"]


def test_hawb_is_optional_and_issue_required(client, admin_h):
    assert client.post(URL, json={"issue": "General question"}, headers=admin_h).status_code == 201
    assert client.post(URL, json={"issue": "   "}, headers=admin_h).status_code == 422
    assert client.post(URL, json={"hawb_no": "X"}, headers=admin_h).status_code == 422


def test_unknown_id_is_404(client, admin_h):
    assert client.patch(f"{URL}/999", json={"note": "x"}, headers=admin_h).status_code == 404
    assert client.post(f"{URL}/999/resolve", headers=admin_h).status_code == 404


def test_only_admin(client, staff_h, viewer_h):
    assert client.get(URL, headers=staff_h).status_code == 403
    assert client.post(URL, json={"issue": "x"}, headers=viewer_h).status_code == 403
