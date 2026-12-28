"""All money math (docs/02-business-rules.md). Pure functions, no database, Decimal only."""

from dataclasses import dataclass, field
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal

ZERO = Decimal("0.00")
_CENT = Decimal("0.01")


def round2(value: Decimal) -> Decimal:
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class HawbTotals:
    origin_charge: Decimal
    hawb_fee: Decimal
    freight_revenue: Decimal
    profit: Decimal
    margin_pct: Decimal | None
    profit_per_kg: Decimal
    cost_per_kg: Decimal
    sell_rate_per_kg: Decimal
    # Profit split 50/50 with UPS (Q60). Only a positive profit is split; a loss is not (None).
    our_profit: Decimal | None = None
    ups_share: Decimal | None = None


def split_profit(profit: Decimal) -> tuple[Decimal | None, Decimal | None]:
    """Our half and UPS's half of a positive profit; the halves always add up to the profit."""
    if profit <= 0:
        return None, None
    ours = round2(profit / 2)
    return ours, profit - ours


def compute_hawb(
    af: Decimal,
    fuel: Decimal,
    pu: Decimal,
    tc: Decimal,
    c16: Decimal,
    c79: Decimal,
    c90: Decimal,
    mawb_fee: Decimal,
    chargeable_kg: Decimal,
) -> HawbTotals:
    origin_charge = round2(pu + tc + c16 + c79 + c90)
    freight_revenue = round2(af + fuel)
    profit = round2(freight_revenue - mawb_fee)
    margin_pct = round2(profit / freight_revenue * 100) if freight_revenue != 0 else None
    our_profit, ups_share = split_profit(profit)
    return HawbTotals(
        origin_charge=origin_charge,
        hawb_fee=round2(af + fuel + origin_charge),
        freight_revenue=freight_revenue,
        profit=profit,
        margin_pct=margin_pct,
        profit_per_kg=round2(profit / chargeable_kg),
        cost_per_kg=round2(mawb_fee / chargeable_kg),
        sell_rate_per_kg=round2(af / chargeable_kg),
        our_profit=our_profit,
        ups_share=ups_share,
    )


VOLUMETRIC_DIVISOR = Decimal("6000")  # cm³ per kg (Q62)


@dataclass(frozen=True)
class DimensionLine:
    pieces: int
    length_cm: Decimal
    breadth_cm: Decimal
    height_cm: Decimal
    actual_kg: Decimal


@dataclass(frozen=True)
class Weights:
    actual_kg: Decimal
    volumetric_kg: Decimal
    chargeable_kg: Decimal


def chargeable_weight(lines: list[DimensionLine]) -> Weights:
    """Cargo billing weight (Q62): the sum of every line's volumetric weight
    (`L × B × H × pieces ÷ 6000`) against the sum of every line's actual weight, whichever is
    higher. Lines are never compared one by one. Rounded once, at the end."""
    actual = round2(sum((line.actual_kg for line in lines), ZERO))
    volume = sum(
        (line.length_cm * line.breadth_cm * line.height_cm * line.pieces for line in lines), ZERO
    )
    volumetric = round2(volume / VOLUMETRIC_DIVISOR)
    return Weights(actual, volumetric, max(actual, volumetric))


def selling_total(selling_rate: Decimal, chargeable_kg: Decimal) -> Decimal:
    """`selling_rate × chargeable_kg`: the all-in amount quoted to the customer (Q65). Shown
    for information only; `af` is typed by staff and never taken from it."""
    return round2(selling_rate * chargeable_kg)


@dataclass(frozen=True)
class ServiceChargeRates:
    pu_rate_per_kg: Decimal
    pu_min: Decimal
    tc_rate_per_kg: Decimal
    tc_min: Decimal
    c16: Decimal
    c79: Decimal
    c90: Decimal


@dataclass(frozen=True)
class ServiceCharges:
    pu: Decimal
    tc: Decimal
    c16: Decimal
    c79: Decimal
    c90: Decimal


def service_charges(rates: ServiceChargeRates, chargeable_kg: Decimal) -> ServiceCharges:
    """pu/tc are `max(chargeable_kg * rate, min)`; c16/c79/c90 are flat amounts
    (02-business-rules.md §5.1.1). Callers zero pu for airport-origin services by passing a
    zeroed rate/min for it (§5.1) — this function only applies the formula."""
    pu = max(round2(chargeable_kg * rates.pu_rate_per_kg), rates.pu_min)
    tc = max(round2(chargeable_kg * rates.tc_rate_per_kg), rates.tc_min)
    return ServiceCharges(pu=pu, tc=tc, c16=rates.c16, c79=rates.c79, c90=rates.c90)


def legacy_origin_split(
    rates: ServiceChargeRates, chargeable_kg: Decimal, origin_charge: Decimal
) -> ServiceCharges | None:
    """Billing report only: split a legacy row's stored origin total with the §5.1 formula.
    Returns None unless the five parts add up to `origin_charge` exactly, so a split that
    disagrees with the stored total is never shown."""
    s = service_charges(rates, chargeable_kg)
    return s if s.pu + s.tc + s.c16 + s.c79 + s.c90 == origin_charge else None


def weight_cost(rate_per_kg: Decimal, chargeable_kg: Decimal) -> Decimal:
    """`chargeable_kg × rate` before the minimum — the billing sheet's PU2 / TC3 columns."""
    return round2(chargeable_kg * rate_per_kg)


def air_freight_excluding_fuel(freight_revenue: Decimal, fuel: Decimal) -> Decimal:
    """Re-import (Q55): the workbook's revenue is AF + Fuel, so AF is the revenue minus Fuel."""
    return round2(freight_revenue - fuel)


@dataclass(frozen=True)
class AllocItem:
    hawb_no: str
    chargeable_kg: Decimal
    overridden: bool = False
    mawb_fee: Decimal = ZERO  # only meaningful when overridden


@dataclass
class AllocationResult:
    shares: dict[str, Decimal] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


def allocate(total_cost: Decimal, items: list[AllocItem]) -> AllocationResult:
    """Split a MAWB's total cost over its HAWBs (02-business-rules §3.1)."""
    if not items:  # nothing to split and nothing to compare
        return AllocationResult()

    shares = {i.hawb_no: i.mawb_fee for i in items if i.overridden}
    warnings: list[str] = []
    open_items = [i for i in items if not i.overridden]

    if open_items:
        remaining = total_cost - sum(shares.values(), ZERO)
        if remaining < 0:
            shares.update({i.hawb_no: ZERO for i in open_items})
            warnings.append("ALLOCATION_NEGATIVE")
        else:
            total_kg = sum((i.chargeable_kg for i in open_items), ZERO)
            for i in open_items:
                shares[i.hawb_no] = round2(remaining * i.chargeable_kg / total_kg)
            diff = remaining - sum((shares[i.hawb_no] for i in open_items), ZERO)
            heaviest = min(open_items, key=lambda i: (-i.chargeable_kg, i.hawb_no))
            shares[heaviest.hawb_no] += diff

    if sum(shares.values(), ZERO) != total_cost:
        warnings.append("CONSOLE_COST_MISMATCH")
    return AllocationResult(shares, warnings)


@dataclass(frozen=True)
class HawbInputs:
    hawb_no: str
    chargeable_kg: Decimal
    af: Decimal
    fuel: Decimal
    pu: Decimal
    tc: Decimal
    c16: Decimal
    c79: Decimal
    c90: Decimal
    mawb_fee_overridden: bool = False
    mawb_fee: Decimal = ZERO  # only meaningful when overridden


@dataclass(frozen=True)
class CalcWarning:
    code: str
    message: str
    hawb_no: str | None = None


@dataclass
class ConsoleResult:
    fees: dict[str, Decimal]
    totals: dict[str, HawbTotals]
    warnings: list[CalcWarning]


def calculate_console(
    total_cost: Decimal, hawbs: list[HawbInputs], margin_floor_pct: Decimal
) -> ConsoleResult:
    """Allocate a MAWB's cost over its HAWBs, then run the formulas and collect warnings.

    Used by both saving and previewing, so the two can never disagree.
    """
    items = [
        AllocItem(h.hawb_no, h.chargeable_kg, h.mawb_fee_overridden, h.mawb_fee) for h in hawbs
    ]
    allocation = allocate(total_cost, items)
    allocated = sum(allocation.shares.values(), ZERO)
    messages = {
        "ALLOCATION_NEGATIVE": f"Overridden MAWB fees exceed the MAWB total cost of {total_cost}",
        "CONSOLE_COST_MISMATCH": (
            f"MAWB fees add up to {allocated} but the MAWB total cost is {total_cost}"
        ),
    }
    warnings = [CalcWarning(code, messages[code]) for code in allocation.warnings]

    totals: dict[str, HawbTotals] = {}
    for h in sorted(hawbs, key=lambda h: h.hawb_no):
        fee = allocation.shares[h.hawb_no]
        t = compute_hawb(h.af, h.fuel, h.pu, h.tc, h.c16, h.c79, h.c90, fee, h.chargeable_kg)
        totals[h.hawb_no] = t
        if t.profit < 0:
            warnings.append(
                CalcWarning(
                    "NEGATIVE_PROFIT",
                    f"HAWB {h.hawb_no} has a negative profit of {t.profit}",
                    h.hawb_no,
                )
            )
        if t.margin_pct is not None and t.margin_pct < margin_floor_pct:
            warnings.append(
                CalcWarning(
                    "LOW_MARGIN",
                    f"HAWB {h.hawb_no} margin {t.margin_pct}% is below {margin_floor_pct}%",
                    h.hawb_no,
                )
            )
    return ConsoleResult(allocation.shares, totals, warnings)


# US Calculator (Q66, ADR-053): a quote only, nothing is stored.
US_HG_PER_KG = Decimal("0.15")
US_DESTINATION_FEES = (("07", Decimal("145")), ("ISF", Decimal("75")), ("ACMS fee", Decimal("15")))
# Optional ticks, DTD/ATD only: code -> (label, flat fee, fee per kg)
US_SURCHARGES = {
    "residential": ("Residential surcharge", Decimal("160"), Decimal("0")),
    "lift_gate": ("Lift gate", Decimal("150"), Decimal("0")),
    "forwarding": ("Forwarding surcharge (0.10/kg)", Decimal("0"), Decimal("0.10")),
}
US_DELIVERY = {  # zone: (rate per kg, minimum)
    "NORMAL": (Decimal("0.25"), Decimal("40")),
    "B1": (Decimal("0.35"), Decimal("50")),
    "B2": (Decimal("0.50"), Decimal("75")),
    "B3": (Decimal("0.75"), Decimal("100")),
}


def up_to_5c(value: Decimal) -> Decimal:
    """US quote per-kg figures only (Q66): 10.23 -> 10.25; an exact 0.05 step stays."""
    return round2((value * 20).to_integral_value(rounding=ROUND_CEILING) / 20)


def us_quote(
    term: str,
    zone: str,
    kg: Decimal,
    origin: Decimal,
    margin_per_kg: Decimal = Decimal("0"),
    af_per_kg: Decimal = Decimal("0"),
    surcharges: frozenset[str] = frozenset(),
) -> tuple[list[dict], dict[str, Decimal]]:
    """Lines and totals. One margin per kg is added to the whole quote. DTA stops at the
    destination airport, so it has no destination fees or delivery."""
    costs = [
        ("af", "Air freight (AF)", kg * af_per_kg),
        ("origin", "Origin charges", origin),
        ("hg", f"H/G ({US_HG_PER_KG}/kg)", kg * US_HG_PER_KG),
    ]
    if term != "DTA":
        costs += [(name, name, fee) for name, fee in US_DESTINATION_FEES]
        rate, minimum = US_DELIVERY[zone]
        costs.append(("delivery", "Delivery", max(kg * rate, minimum)))
        costs += [
            (code, label, flat + kg * per_kg)
            for code, (label, flat, per_kg) in US_SURCHARGES.items()
            if code in surcharges
        ]
    lines = [
        {"code": code, "label": label, "amount": round2(cost), "per_kg": up_to_5c(cost / kg)}
        for code, label, cost in costs
    ]
    amount = sum((line["amount"] for line in lines), Decimal("0"))
    margin = round2(margin_per_kg * kg)
    total = amount + margin
    totals = {"amount": amount, "margin": margin, "total": total, "per_kg": up_to_5c(total / kg)}
    return lines, totals
