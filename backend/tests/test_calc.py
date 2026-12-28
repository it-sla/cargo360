from decimal import Decimal as D
from pathlib import Path

import pytest

from app.services import calc
from app.services.calc import (
    AllocItem,
    ServiceChargeRates,
    allocate,
    compute_hawb,
    legacy_origin_split,
    service_charges,
    weight_cost,
)


def test_vector_4_1_single_hawb_formulas():
    t = compute_hawb(
        af=D("3000.00"),
        fuel=D("400.00"),
        pu=D("25.00"),
        tc=D("10.00"),
        c16=D("15.00"),
        c79=D("15.00"),
        c90=D("20.00"),
        mawb_fee=D("2778.07"),
        chargeable_kg=D("800.00"),
    )
    assert t.origin_charge == D("85.00")
    assert t.hawb_fee == D("3485.00")
    assert t.freight_revenue == D("3400.00")
    assert t.profit == D("621.93")
    assert t.margin_pct == D("18.29")
    assert t.profit_per_kg == D("0.78")
    assert t.cost_per_kg == D("3.47")
    assert t.sell_rate_per_kg == D("3.75")


def test_margin_is_none_when_freight_revenue_is_zero():
    t = compute_hawb(*[D("0.00")] * 7, mawb_fee=D("50.00"), chargeable_kg=D("10.00"))
    assert t.freight_revenue == D("0.00")
    assert t.margin_pct is None
    assert t.profit == D("-50.00")


def item(hawb_no, kg, override=None):
    return AllocItem(hawb_no, D(kg), override is not None, D(override) if override else D("0.00"))


CASES = [
    ("A single", "2778.07", [item("H1", "800")], {"H1": "2778.07"}, []),
    (
        "B even",
        "1000.00",
        [item("H1", "100"), item("H2", "200"), item("H3", "300")],
        {"H1": "166.67", "H2": "333.33", "H3": "500.00"},
        [],
    ),
    (
        "C rounding",
        "100.00",
        [item("H1", "1"), item("H2", "1"), item("H3", "1")],
        {"H1": "33.34", "H2": "33.33", "H3": "33.33"},
        [],
    ),
    (
        "D override",
        "1000.00",
        [item("H1", "50", "400.00"), item("H2", "100"), item("H3", "300")],
        {"H1": "400.00", "H2": "150.00", "H3": "450.00"},
        [],
    ),
    (
        "E negative",
        "500.00",
        [item("H1", "100", "600.00"), item("H2", "100")],
        {"H1": "600.00", "H2": "0.00"},
        ["ALLOCATION_NEGATIVE", "CONSOLE_COST_MISMATCH"],
    ),
    (
        "F all overridden, mismatch",
        "1000.00",
        [item("H1", "100", "300.00"), item("H2", "100", "500.00")],
        {"H1": "300.00", "H2": "500.00"},
        ["CONSOLE_COST_MISMATCH"],
    ),
    (
        "G legacy import",
        "1234.56",
        [item("H1", "10", "1000.00"), item("H2", "5", "234.56")],
        {"H1": "1000.00", "H2": "234.56"},
        [],
    ),
]


@pytest.mark.parametrize(("name", "total", "items", "shares", "warnings"), CASES)
def test_allocation_cases(name, total, items, shares, warnings):
    result = allocate(D(total), items)
    assert result.shares == {k: D(v) for k, v in shares.items()}
    assert result.warnings == warnings


def test_allocation_shares_keep_two_decimals():
    result = allocate(D("100.00"), [item("H1", "1"), item("H2", "1"), item("H3", "1")])
    assert all(s.as_tuple().exponent == -2 for s in result.shares.values())


def test_allocation_tie_goes_to_smallest_hawb_no_regardless_of_input_order():
    result = allocate(D("100.00"), [item("H3", "1"), item("H1", "1"), item("H2", "1")])
    assert result.shares["H1"] == D("33.34")


def test_allocation_with_no_hawbs_is_empty():
    assert allocate(D("100.00"), []).shares == {}


def test_calc_module_never_uses_float():
    assert "float" not in Path(calc.__file__).read_text()


# 02-business-rules.md §5.1.1 — DTD/DTA rates (as seeded).
DTD_RATES = ServiceChargeRates(
    pu_rate_per_kg=D("0.09"),
    pu_min=D("25.00"),
    tc_rate_per_kg=D("0.06"),
    tc_min=D("15.00"),
    c16=D("5.00"),
    c79=D("15.00"),
    c90=D("25.00"),
)
ZERO_RATES = ServiceChargeRates(
    pu_rate_per_kg=D("0"), pu_min=D("0"), tc_rate_per_kg=D("0"), tc_min=D("0"),
    c16=D("5.00"), c79=D("15.00"), c90=D("25.00"),
)  # fmt: skip


def test_service_charges_uses_the_minimum_below_breakeven_weight():
    # 100 kg: 100*0.09=9.00 < pu_min 25; 100*0.06=6.00 < tc_min 15.
    charges = service_charges(DTD_RATES, D("100.00"))
    assert (charges.pu, charges.tc) == (D("25.00"), D("15.00"))
    assert (charges.c16, charges.c79, charges.c90) == (D("5.00"), D("15.00"), D("25.00"))


def test_service_charges_uses_the_rate_above_breakeven_weight():
    # 500 kg: 500*0.09=45.00 > 25; 500*0.06=30.00 > 15.
    charges = service_charges(DTD_RATES, D("500.00"))
    assert (charges.pu, charges.tc) == (D("45.00"), D("30.00"))


def test_service_charges_rounds_half_up_to_the_cent():
    # 277.78 kg * 0.06 = 16.6668 -> rounds to 16.67.
    charges = service_charges(DTD_RATES, D("277.78"))
    assert charges.tc == D("16.67")


def test_service_charges_zero_rates_give_zero_pu_and_tc_but_keep_flat_fees():
    charges = service_charges(ZERO_RATES, D("800.00"))
    assert (charges.pu, charges.tc) == (D("0.00"), D("0.00"))
    assert (charges.c16, charges.c79, charges.c90) == (D("5.00"), D("15.00"), D("25.00"))


def hawb(no, kg, af, **over):
    values = dict(fuel="0", pu="0", tc="0", c16="0", c79="0", c90="0")
    values.update(over)
    return calc.HawbInputs(no, D(kg), D(af), *(D(v) for v in list(values.values())))


def test_calculate_console_applies_shares_totals_and_warnings():
    result = calc.calculate_console(
        D("1500.00"), [hawb("H2", "100", "1000.00"), hawb("H1", "100", "1000.00")], D("5")
    )
    assert result.fees == {"H1": D("750.00"), "H2": D("750.00")}
    assert result.totals["H1"].profit == D("250.00")
    assert result.warnings == []

    negative = calc.calculate_console(D("1500.00"), [hawb("H1", "100", "1000.00")], D("5"))
    assert [(w.code, w.hawb_no) for w in negative.warnings] == [
        ("NEGATIVE_PROFIT", "H1"),
        ("LOW_MARGIN", "H1"),
    ]


def test_calculate_console_low_margin_uses_the_floor_and_skips_zero_revenue():
    low = calc.calculate_console(D("960.00"), [hawb("H1", "10", "1000.00")], D("5"))
    assert [w.code for w in low.warnings] == ["LOW_MARGIN"]
    assert calc.calculate_console(D("960.00"), [hawb("H1", "10", "1000.00")], D("4")).warnings == []
    no_revenue = calc.calculate_console(D("10.00"), [hawb("H1", "10", "0")], D("5"))
    assert [w.code for w in no_revenue.warnings] == ["NEGATIVE_PROFIT"]


DTD_RATES = ServiceChargeRates(D("0.09"), D("25"), D("0.06"), D("15"), D("5"), D("15"), D("25"))


def test_legacy_origin_split_uses_the_formula_when_it_adds_up_to_the_stored_total():
    s = legacy_origin_split(DTD_RATES, D("635"), D("140.25"))
    assert (s.pu, s.tc, s.c16, s.c79, s.c90) == (D("57.15"), D("38.10"), D(5), D(15), D(25))
    s = legacy_origin_split(DTD_RATES, D("80"), D("85"))  # minimums apply: 25 + 15 + 45
    assert (s.pu, s.tc) == (D(25), D(15))


def test_legacy_origin_split_is_none_when_it_does_not_add_up():
    assert legacy_origin_split(DTD_RATES, D("560"), D("38.60")) is None


def test_legacy_origin_split_for_airport_origin_is_tc_plus_16():
    atd = ServiceChargeRates(D(0), D(0), D("0.06"), D("15"), D("5"), D(0), D(0))
    s = legacy_origin_split(atd, D("560"), D("38.60"))
    assert (s.pu, s.tc, s.c16, s.c79, s.c90) == (D(0), D("33.60"), D(5), D(0), D(0))
    assert legacy_origin_split(atd, D("750"), D("50")).tc == D("45.00")


def test_weight_cost_is_kg_times_rate_without_the_minimum():
    assert weight_cost(D("0.09"), D("80")) == D("7.20")
    assert weight_cost(D("0.06"), D("80")) == D("4.80")


def test_profit_split_halves_a_positive_profit_and_the_halves_add_up():
    # profit 3,958.40 - 1,500.00 = 2,458.40 -> 1,229.20 each (Q60)
    t = calc.compute_hawb(D("3958.40"), D("0"), D("0"), D("15"), D("5"), D("0"), D("0"),
                          D("1500.00"), D("220"))  # fmt: skip
    assert (t.profit, t.our_profit, t.ups_share) == (D("2458.40"), D("1229.20"), D("1229.20"))


def test_profit_split_odd_cent_goes_to_ups_and_always_sums_to_profit():
    ours, ups = calc.split_profit(D("0.03"))  # half = 0.015 -> 0.02 (half up)
    assert (ours, ups) == (D("0.02"), D("0.01"))
    assert calc.split_profit(D("10.01")) == (D("5.01"), D("5.00"))


def test_profit_split_is_none_for_zero_or_a_loss():
    assert calc.split_profit(D("0.00")) == (None, None)
    assert calc.split_profit(D("-100.00")) == (None, None)
    t = calc.compute_hawb(D("100"), D("0"), D("0"), D("0"), D("0"), D("0"), D("0"),
                          D("250"), D("10"))  # fmt: skip
    assert t.profit == D("-150.00") and t.our_profit is None and t.ups_share is None


def _line(pieces, length, breadth, height, kg):
    return calc.DimensionLine(pieces, D(length), D(breadth), D(height), D(kg))


def test_chargeable_weight_is_the_higher_of_the_two_totals_not_line_by_line():
    # line 1: 12 kg volumetric but 30 kg actual; line 2: 20 kg volumetric but 1 kg actual.
    # Per line the heavier would be 30 + 20 = 50; the rule compares the totals: 31 vs 32.
    lines = [_line(3, "40", "30", "20", "30"), _line(2, "50", "40", "30", "1")]
    w = calc.chargeable_weight(lines)
    assert (w.actual_kg, w.volumetric_kg, w.chargeable_kg) == (D("31.00"), D("32.00"), D("32.00"))
    bigger_actual = [_line(3, "40", "30", "20", "30"), _line(2, "50", "40", "30", "9")]
    assert calc.chargeable_weight(bigger_actual).chargeable_kg == D("39.00")


def test_volumetric_weight_is_rounded_once_on_the_total_half_up():
    # 10 x 10 x 10 = 1000 cm3 / 6000 = 0.1667 kg per piece; 3 pieces = 0.50 kg exactly
    assert calc.chargeable_weight([_line(3, "10", "10", "10", "0.01")]).volumetric_kg == D("0.50")
    # two lines of 0.1667 each: the total 0.3333 -> 0.33 (rounding each line first would give 0.34)
    two = [_line(1, "10", "10", "10", "0.01"), _line(1, "10", "10", "10", "0.01")]
    assert calc.chargeable_weight(two).volumetric_kg == D("0.33")
    assert calc.chargeable_weight([_line(1, "30", "10", "10", "0.01")]).volumetric_kg == D("0.50")


def test_air_freight_is_rate_times_chargeable_weight_rounded_half_up():
    assert calc.selling_total(D("5.30"), D("44.00")) == D("233.20")
    assert calc.selling_total(D("3.33"), D("10.05")) == D("33.47")  # 33.4665 -> 33.47


def test_us_quote_delivery_minimums_and_terms():
    lines, totals = calc.us_quote("DTD", "NORMAL", D("100"), D("85"), D("0.10"))
    assert totals["total"] == D("385.00") and totals["margin"] == D("10.00")

    def delivery(zone, kg):
        return calc.us_quote("ATD", zone, D(kg), D("0"))[0][-1]["amount"]

    assert [delivery(z, "100") for z in ("NORMAL", "B1", "B2", "B3")] == [40, 50, 75, 100]
    assert [delivery(z, "1000") for z in ("NORMAL", "B1", "B2", "B3")] == [250, 350, 500, 750]
    dta = calc.us_quote("DTA", "B3", D("100"), D("85"))[0]
    assert [line["code"] for line in dta] == ["af", "origin", "hg"]
    af = calc.us_quote("DTA", "B3", D("100"), D("85"), D("0"), D("2.50"))[0][0]
    assert af["amount"] == D("250.00")


def test_us_quote_surcharges_are_optional_and_not_for_dta():
    ticked = frozenset({"residential", "lift_gate", "forwarding"})

    def quote(term, surcharges):
        return calc.us_quote(term, "NORMAL", D("200"), D("85"), D("0"), D("0"), surcharges)

    extra = quote("DTD", ticked)[1]["total"] - quote("DTD", frozenset())[1]["total"]
    assert extra == D("330.00")  # 160 + 150 + 200 x 0.10
    assert quote("DTA", ticked)[1] == quote("DTA", frozenset())[1]


def test_us_per_kg_rounds_up_to_the_next_5_cents():
    got = [calc.up_to_5c(D(v)) for v in ("10.23", "10.25", "10.2501", "0.425")]
    assert got == [D("10.25"), D("10.25"), D("10.30"), D("0.45")]
