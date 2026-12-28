from datetime import date, timedelta

import pytest

from app.services.delivery import delivery_overdue, working_days_after
from tests.helpers import body, get, make_mawb, post

MON = date(2026, 12, 7)  # a Monday


def test_working_days_skip_weekends():
    assert working_days_after(MON, MON) == 0
    assert working_days_after(MON, date(2026, 12, 4)) == 0  # end before start
    assert working_days_after(MON, date(2026, 12, 11)) == 4  # Tue..Fri
    assert working_days_after(MON, date(2026, 12, 12)) == 4  # Saturday adds nothing
    assert working_days_after(MON, date(2026, 12, 13)) == 4  # nor Sunday
    assert working_days_after(MON, date(2026, 12, 14)) == 5  # next Monday
    assert working_days_after(MON, date(2026, 12, 21)) == 10
    assert working_days_after(date(2026, 12, 11), date(2026, 12, 14)) == 1  # Fri -> Mon
    assert working_days_after(date(2026, 12, 12), date(2026, 12, 14)) == 1  # Sat -> Mon


@pytest.mark.parametrize("start", [MON + timedelta(days=n) for n in range(7)])
def test_working_days_match_a_day_by_day_count(start):
    for span in range(0, 40):
        end = start + timedelta(days=span)
        walked = sum(1 for i in range(1, span + 1) if (start + timedelta(days=i)).weekday() < 5)
        assert working_days_after(start, end) == walked


def test_flag_only_after_seven_working_days_and_only_when_not_delivered():
    seven = date(2026, 12, 16)  # exactly 7 working days after MON: not yet
    assert not delivery_overdue(MON, None, seven)
    assert delivery_overdue(MON, None, date(2026, 12, 17))  # the 8th working day
    assert not delivery_overdue(MON, date(2026, 12, 15), date(2026, 12, 30))  # delivered


def _booked(days_ago):
    return (date.today() - timedelta(days=days_ago)).isoformat()


def test_api_flags_an_old_booking_without_a_delivery_date(client, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10", booking_date=_booked(30)))
    post(client, staff_h, body(ids, "HAWB000002", "10", booking_date=_booked(1)))
    assert get(client, staff_h, "HAWB000001")["delivery_overdue"] is True
    assert get(client, staff_h, "HAWB000002")["delivery_overdue"] is False


def test_entering_delivered_on_clears_the_flag_and_it_can_be_removed(client, ids, staff_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10", booking_date=_booked(30)))
    url = "/api/v1/hawbs/HAWB000001"
    r = client.patch(url, json={"delivered_on": date.today().isoformat()}, headers=staff_h)
    assert r.status_code == 200, r.text
    assert r.json()["data"]["delivered_on"] == date.today().isoformat()
    assert r.json()["data"]["delivery_overdue"] is False
    r = client.patch(url, json={"delivered_on": None}, headers=staff_h)
    assert r.json()["data"]["delivered_on"] is None and r.json()["data"]["delivery_overdue"] is True
    for bad in ("not-a-date", _booked(31)):  # junk, or before the booking date
        r = client.patch(url, json={"delivered_on": bad}, headers=staff_h)
        assert r.status_code == 422, bad


def test_delivered_on_can_be_set_on_create(client, ids, staff_h):
    make_mawb(client, staff_h)
    payload = body(ids, "HAWB000001", "10", delivered_on="2026-03-02")
    assert post(client, staff_h, payload).json()["data"]["delivered_on"] == "2026-03-02"


def test_delivery_business_days_count_from_booking(client, ids, staff_h):
    make_mawb(client, staff_h)
    dates = {"booking_date": "2026-03-06", "delivered_on": "2026-03-10"}  # Friday to Tuesday
    out = post(client, staff_h, body(ids, "HAWB000001", "10", **dates)).json()["data"]
    assert out["delivery_business_days"] == 2
    out = post(client, staff_h, body(ids, "HAWB000002", "10")).json()["data"]
    assert out["delivery_business_days"] is None


def test_viewer_cannot_set_delivered_on(client, ids, staff_h, viewer_h):
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWB000001", "10"))
    r = client.patch(
        "/api/v1/hawbs/HAWB000001", json={"delivered_on": "2026-03-02"}, headers=viewer_h
    )
    assert r.status_code == 403
