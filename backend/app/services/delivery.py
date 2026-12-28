"""Delivery-date warning (Q64, ADR-052): staff are asked for it 7 working days after booking."""

from datetime import date, timedelta

DELIVERY_LIMIT_WORKING_DAYS = 7


def working_days_after(start: date, end: date) -> int:
    """Mon-Fri days in (start, end]; 0 when end <= start. No public-holiday calendar."""
    if end <= start:
        return 0
    days = (end - start).days
    full_weeks, extra = divmod(days, 7)
    count = full_weeks * 5
    count += sum(1 for i in range(1, extra + 1) if (start + timedelta(days=i)).weekday() < 5)
    return count


def delivery_overdue(booking_date: date, delivered_on: date | None, today: date) -> bool:
    """True once more than 7 working days passed since booking with no delivery date."""
    if delivered_on is not None:
        return False
    return working_days_after(booking_date, today) > DELIVERY_LIMIT_WORKING_DAYS
