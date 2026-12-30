from decimal import Decimal

from tests.helpers import body, make_mawb, post
from tests.test_hawb_list import data as report_data  # noqa: F401


def kpis(client, headers, **params):
    r = client.get("/api/v1/reports/kpis", params=params, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def rows_by(client, headers, path, key="key", **params):
    r = client.get(f"/api/v1/reports/{path}", params=params, headers=headers)
    assert r.status_code == 200, r.text
    body_ = r.json()
    return {row[key]: row for row in body_["rows"]}, body_


# --- the key acceptance check: ratios from sums, not averaged per row -------------------


def test_ratios_are_computed_from_sums_not_averaged(client, ids, staff_h, viewer_h):
    make_mawb(client, staff_h, mawb_no="160-11111111", total="50.00")
    post(client, staff_h, body(ids, "HAWBR0001", "10", mawb_no="160-11111111", af="100.00"))
    make_mawb(client, staff_h, mawb_no="160-22222222", total="900.00")
    post(client, staff_h, body(ids, "HAWBR0002", "10", mawb_no="160-22222222", af="1000.00"))

    data_ = kpis(client, viewer_h)
    assert data_["profit"] == "150.00" and data_["freight_revenue"] == "1100.00"
    # naive average of the two per-row margins (50%, 10%) would be 30.00 - sum-based is not.
    assert data_["margin_pct"] == "13.64"


def test_grouped_rows_carry_previous_period_matching_kpis(client, ids, staff_h, viewer_h):
    make_mawb(client, staff_h, mawb_no="160-33333333", total="100.00")
    last_year = body(ids, "HAWBP0001", "10", mawb_no="160-33333333", af="100.00")
    this_year = body(ids, "HAWBP0002", "20", mawb_no="160-33333333", af="200.00")
    post(client, staff_h, {**last_year, "booking_date": "2025-03-05"})
    post(client, staff_h, {**this_year, "booking_date": "2026-03-05"})
    params = {"date_from": "2026-03-01", "date_to": "2026-03-31"}
    prev = kpis(client, viewer_h, **params)["previous_period"]
    assert prev["shipments"] == 1

    rows, _ = rows_by(client, viewer_h, "by-customer", **params)
    (row,) = rows.values()
    assert row["previous_period"]["freight_revenue"] == prev["freight_revenue"]
    assert row["id"] == ids["customer"].id

    rows, _ = rows_by(client, viewer_h, "by-destination", compare="pop", **params)
    assert all(r["previous_period"] is None for r in rows.values())


# --- every common filter, on at least one report ----------------------------------------


def test_date_range_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, date_from="2026-01-01", date_to="2026-01-31")["shipments"] == 1
    assert kpis(client, viewer_h, date_from="2026-03-01", date_to="2026-03-31")["shipments"] == 1


def test_direction_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, direction="IMPORT")["shipments"] == 2


def test_freight_term_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, freight_term="FC")["shipments"] == 1


def test_fc_left_out_unless_asked_for(client, report_data, viewer_h):  # noqa: F811
    """ADR-044: reports count PP/IFC only, like the Performance sheet; FC on request."""
    out = kpis(client, viewer_h)
    assert out["shipments"] == 3 and out["freight_revenue"] == "650.00"
    term, _ = rows_by(client, viewer_h, "by-freight-term", freight_term="FC")
    assert {k: v["shipments"] for k, v in term.items()} == {"FC": 1}


def test_service_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, service="ATD")["shipments"] == 1


def test_ae_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, ae_id=report_data["aj"].id)["shipments"] == 2


def test_product_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, product_id=report_data["tea"].id)["shipments"] == 2


def test_customer_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, customer_id=report_data["alpha"].id)["shipments"] == 1


def test_airline_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, airline_id=report_data["cx"].id)["shipments"] == 1


def test_destination_airport_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, destination_airport_id=report_data["jfk"].id)["shipments"] == 2


def test_country_code_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, country_code="US")["shipments"] == 2


def test_include_legacy_filter(client, report_data, viewer_h):  # noqa: F811
    assert kpis(client, viewer_h, include_legacy=True)["shipments"] == 3
    assert kpis(client, viewer_h, include_legacy=False)["shipments"] == 2


# --- grouped reports ----------------------------------------------------------------------


def test_by_customer_groups_and_last_booking_date(client, report_data, viewer_h):  # noqa: F811
    rows, resp = rows_by(client, viewer_h, "by-customer", key="label")
    # A2 (FC, 2026-01-20) is left out of reports (ADR-044).
    assert rows["Alpha Corp"]["shipments"] == 1 and rows["Alpha Corp"]["chargeable_kg"] == "100.00"
    assert rows["Alpha Corp"]["last_booking_date"] == "2026-01-05"
    assert rows["Beta Ltd"]["shipments"] == 2
    assert resp["totals"]["shipments"] == 3


def test_by_airline_kg_share_pct(client, report_data, viewer_h):  # noqa: F811
    rows, resp = rows_by(client, viewer_h, "by-airline")
    total_kg = Decimal(resp["totals"]["chargeable_kg"])
    expected = (Decimal("100.00") / total_kg * 100).quantize(Decimal("0.01"))
    assert Decimal(rows["CX"]["kg_share_pct"]) == expected


def test_by_destination_label_falls_back_to_code_without_city(client, report_data, viewer_h):  # noqa: F811
    rows, _ = rows_by(client, viewer_h, "by-destination")
    assert rows["JFK"]["label"] == "JFK"
    assert rows["JFK"]["shipments"] == 2


def test_by_country(client, report_data, viewer_h):  # noqa: F811
    rows, _ = rows_by(client, viewer_h, "by-country")
    assert rows["US"]["shipments"] == 2 and rows["GB"]["shipments"] == 1


def test_by_product(client, report_data, viewer_h):  # noqa: F811
    rows, _ = rows_by(client, viewer_h, "by-product")
    assert rows["TEA"]["shipments"] == 2 and "CARPET" not in rows  # CARPET is only on FC A2


def test_by_ae(client, report_data, viewer_h):  # noqa: F811
    rows, _ = rows_by(client, viewer_h, "by-ae")
    assert rows["AJ"]["shipments"] == 2 and "BD" not in rows  # BD is only on FC A2
    assert rows["AJ"]["inquiries"] == 0 and rows["AJ"]["win_rate_pct"] is None


def test_by_lane_key_format(client, report_data, viewer_h):  # noqa: F811
    rows, _ = rows_by(client, viewer_h, "by-lane")
    assert "KTM-JFK" in rows and rows["KTM-JFK"]["shipments"] == 2
    assert rows["KTM-JFK"]["inquiries"] == 0 and rows["KTM-JFK"]["win_rate_pct"] is None


def test_consoles_report(client, report_data, viewer_h):  # noqa: F811
    rows, _ = rows_by(client, viewer_h, "consoles")
    assert rows["CONSOLE"]["shipments"] == 1 and rows["SINGLE"]["shipments"] == 2


def test_by_month_without_target_has_null_achievement(client, report_data, viewer_h):  # noqa: F811
    rows, _ = rows_by(client, viewer_h, "by-month")
    jan = rows["2026-01"]
    assert jan["shipments"] == 1
    assert jan["grate_target"] is None and jan["grate_achievement_pct"] is None


def test_by_month_with_target_computes_achievement_pct(
    client,
    report_data,  # noqa: F811
    admin_h,
    viewer_h,
):
    client.put(
        "/api/v1/targets/2026-01",
        json={"grate_target": "100.00", "weight_target_kg": "400.00"},
        headers=admin_h,
    )
    rows, _ = rows_by(client, viewer_h, "by-month")
    jan = rows["2026-01"]
    assert jan["grate_target"] == "100.00"
    grate_pct = Decimal(jan["profit"]) / Decimal("100.00") * 100
    weight_pct = Decimal(jan["chargeable_kg"]) / Decimal("400.00") * 100
    assert jan["grate_achievement_pct"] == f"{grate_pct:.2f}"
    assert jan["weight_achievement_pct"] == f"{weight_pct:.2f}"


def test_pipeline_report_and_win_rate(client, ids, staff_h, viewer_h):
    def make(**over):
        payload = {
            "inquiry_date": "2026-01-01",
            "direction": "EXPORT",
            "shipper_text": "Demo Shipper",
            **over,
        }
        r = client.post("/api/v1/inquiries", json=payload, headers=staff_h)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    won_id = make()
    make()  # not in the pipeline yet: listed, but left out of the win rate (Q71)
    pipeline_id = make()
    client.post(f"/api/v1/inquiries/{pipeline_id}/pipeline", headers=staff_h)
    lost_id = make()
    client.post(f"/api/v1/inquiries/{lost_id}/lost", json={"lost_reason": "price"}, headers=staff_h)
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWBP00001", "10", inquiry_id=won_id))

    r = client.get("/api/v1/reports/pipeline", headers=viewer_h)
    assert r.status_code == 200, r.text
    out = r.json()
    counts = {row["status"]: row["count"] for row in out["rows"]}
    assert counts == {"INQUIRY": 1, "PIPELINE": 1, "WON": 1, "LOST": 1}
    assert out["win_rate_pct"] == "33.33"


def test_sort_param_on_a_grouped_report(client, report_data, viewer_h):  # noqa: F811
    r = client.get("/api/v1/reports/by-customer", params={"sort": "shipments"}, headers=viewer_h)
    shipments = [row["shipments"] for row in r.json()["rows"]]
    assert shipments == sorted(shipments)


def test_kpis_consoles_singles_and_previous_period(client, report_data, viewer_h):  # noqa: F811
    out = kpis(client, viewer_h, date_from="2026-01-01", date_to="2026-01-31")
    assert out["consoles"] == 1 and out["singles"] == 0  # one console MAWB (160-...), no singles
    assert out["previous_period"]["shipments"] == 0


# --- ADR-024: new VIEWER dashboard reports --------------------------------------------------


def test_by_service_and_freight_term_and_direction(client, report_data, viewer_h):  # noqa: F811
    svc, _ = rows_by(client, viewer_h, "by-service")
    assert {k: v["shipments"] for k, v in svc.items()} == {"DTD": 1, "ATD": 1, "ATA": 1}
    term, _ = rows_by(client, viewer_h, "by-freight-term")
    assert {k: v["shipments"] for k, v in term.items()} == {"PP": 2, "IFC": 1}
    direction, _ = rows_by(client, viewer_h, "by-direction")
    assert {k: v["shipments"] for k, v in direction.items()} == {"EXPORT": 1, "IMPORT": 2}
    won, _ = rows_by(client, viewer_h, "by-won-type")
    assert {k: v["shipments"] for k, v in won.items()} == {"LOCAL": 3}


def test_customer_mix_new_vs_returning_and_concentration(client, report_data, viewer_h):  # noqa: F811
    r = client.get("/api/v1/reports/customer-mix", headers=viewer_h)
    assert r.status_code == 200, r.text
    out = r.json()
    months = {m["month"]: m for m in out["months"]}
    # Alpha first ships in Jan, Beta first ships in Feb.
    assert months["2026-01"]["new_customers"] == 1 and months["2026-01"]["returning_customers"] == 0
    assert months["2026-02"]["new_customers"] == 1
    assert months["2026-03"]["new_customers"] == 0 and months["2026-03"]["returning_customers"] == 1
    assert out["top5_profit_share_pct"] == "100.00"


def test_kpis_has_active_customers_and_win_rate(client, report_data, viewer_h):  # noqa: F811
    out = kpis(client, viewer_h, date_from="2026-01-01", date_to="2026-03-31")
    assert out["active_customers"] == 2
    assert out["win_rate_pct"] is None  # no inquiries in the fixture


def test_lost_reasons_inquiry_trend_and_quote_vs_actual(client, ids, staff_h, viewer_h):
    def inquiry(**over):
        payload = {
            "inquiry_date": "2026-01-10",
            "direction": "EXPORT",
            "destination_airport_id": ids["jfk"].id,
            "shipper_text": "Demo Shipper",
            **over,
        }
        r = client.post("/api/v1/inquiries", json=payload, headers=staff_h)
        assert r.status_code == 201, r.text
        return r.json()["id"]

    won_id = inquiry(offered_rate="4.00")
    lost_a = inquiry()
    lost_b = inquiry()
    inquiry()  # still at the inquiry stage: counted, not rated (Q71)
    for lost_id, reason in ((lost_a, "price"), (lost_b, "price")):
        client.post(
            f"/api/v1/inquiries/{lost_id}/lost", json={"lost_reason": reason}, headers=staff_h
        )
    make_mawb(client, staff_h)
    post(client, staff_h, body(ids, "HAWBQ00001", "10", inquiry_id=won_id, af="50.00"))

    lost = client.get("/api/v1/reports/lost-reasons", headers=viewer_h).json()
    assert lost["rows"] == [{"reason": "price", "count": 2, "chargeable_kg": "0.00"}]
    trend = client.get("/api/v1/reports/inquiry-trend", headers=viewer_h).json()["rows"]
    assert trend == [{"month": "2026-01", "inquiries": 4, "won": 1, "win_rate_pct": "33.33"}]
    quote = client.get("/api/v1/reports/quote-vs-actual", headers=viewer_h).json()["rows"]
    assert len(quote) == 1 and quote[0]["won"] == 1
    assert quote[0]["avg_offered_rate"] == "4.00"
    assert quote[0]["actual_sell_rate_per_kg"] == "5.00"


def test_search_finds_customers_destinations_and_aes(client, report_data, viewer_h):  # noqa: F811
    def found(q):
        r = client.get("/api/v1/reports/search", params={"q": q}, headers=viewer_h)
        assert r.status_code == 200, r.text
        return {(x["type"], x["label"]) for x in r.json()}

    assert ("customer", "Alpha Corp") in found("alph")
    assert ("destination", "JFK") in found("jfk")
    assert ("ae", "AJ") in found("aj")
    assert client.get("/api/v1/reports/search", headers=viewer_h).json() == []


def test_new_reports_are_viewer_only(client, staff_h, admin_h):
    for headers in (staff_h, admin_h):
        for path in ("by-service", "customer-mix", "lost-reasons", "inquiry-trend", "search"):
            assert client.get(f"/api/v1/reports/{path}", headers=headers).status_code == 403


def test_filter_options_lists_active_masters_for_viewer_only(
    client,
    report_data,  # noqa: F811
    viewer_h,
    staff_h,
):
    r = client.get("/api/v1/reports/filter-options", headers=viewer_h)
    assert r.status_code == 200, r.text
    out = r.json()
    assert set(out) == {"aes", "products", "customers", "airlines", "airports"}
    assert {"id": report_data["alpha"].id, "label": "Alpha Corp"} in out["customers"]
    assert client.get("/api/v1/reports/filter-options", headers=staff_h).status_code == 403


def test_kpis_sum_our_profit_and_ups_share_and_skip_losses(client, ids, staff_h, viewer_h):
    make_mawb(client, staff_h, mawb_no="160-11111111", total="50.00")
    post(client, staff_h, body(ids, "HAWBR0001", "1", mawb_no="160-11111111", af="100.01"))
    make_mawb(client, staff_h, mawb_no="160-22222222", total="900.00")
    post(client, staff_h, body(ids, "HAWBR0002", "10", mawb_no="160-22222222", af="500.00"))  # loss
    data_ = kpis(client, viewer_h)
    assert data_["profit"] == "-349.99"  # 50.01 + (-400.00)
    # only the positive profit (50.01) is split: 25.01 ours (half up) + 25.00 UPS
    assert (data_["our_profit"], data_["ups_share"]) == ("25.01", "25.00")


def test_viewer_split_uses_stored_shares_and_keeps_losses_in_gross(client, ids, staff_h, viewer_h):
    for i, af in enumerate(("120.01", "95.00"), 1):
        number = f"160-1234567{i}"
        make_mawb(client, staff_h, mawb_no=number, total="100.00")
        post(client, staff_h, body(ids, f"HAWBS000{i}", "10", mawb_no=number, af=af))
    summary = kpis(client, viewer_h)
    rows, report = rows_by(client, viewer_h, "by-month")
    for metric in (summary, report["totals"], *rows.values()):
        assert metric["profit"] == "15.01"
        assert metric["ups_share"] == "10.00"
        assert metric["our_profit"] == "10.01"
