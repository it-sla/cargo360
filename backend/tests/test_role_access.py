"""ADR-023: STAFF = Entry/Shipments/MAWBs/Inquiries/Masters, VIEWER = Dashboard/reports
only, ADMIN = Admin (users/targets/charges/settings/import) + Masters only. One table of
expected 403s per role, covering what's not already exercised by each router's own tests.
"""

import pytest

FORBIDDEN_FOR_ADMIN = [
    ("get", "/api/v1/hawbs"),
    ("get", "/api/v1/mawbs"),
    ("get", "/api/v1/inquiries"),
]

FORBIDDEN_FOR_VIEWER = [
    ("get", "/api/v1/hawbs"),
    ("get", "/api/v1/mawbs"),
    ("get", "/api/v1/inquiries"),
    ("get", "/api/v1/airlines"),
]

FORBIDDEN_FOR_STAFF = [
    ("get", "/api/v1/reports/kpis"),
    ("get", "/api/v1/reports/insights"),
    ("get", "/api/v1/users"),
    ("get", "/api/v1/targets"),
    ("get", "/api/v1/settings"),
]


@pytest.mark.parametrize("method, path", FORBIDDEN_FOR_ADMIN)
def test_admin_cannot_reach_operations_endpoints(client, admin_h, method, path):
    r = getattr(client, method)(path, headers=admin_h)
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize("method, path", FORBIDDEN_FOR_VIEWER)
def test_viewer_cannot_reach_operations_or_masters_endpoints(client, viewer_h, method, path):
    r = getattr(client, method)(path, headers=viewer_h)
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize("method, path", FORBIDDEN_FOR_STAFF)
def test_staff_cannot_reach_admin_or_report_endpoints(client, staff_h, method, path):
    r = getattr(client, method)(path, headers=staff_h)
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"


def test_admin_cannot_use_calc_preview(client, admin_h):
    r = client.post("/api/v1/calc/preview", json={}, headers=admin_h)
    assert r.status_code == 403


def test_viewer_cannot_use_calc_preview(client, viewer_h):
    r = client.post("/api/v1/calc/preview", json={}, headers=viewer_h)
    assert r.status_code == 403
