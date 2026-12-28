"""07-excel-import.md section 8: `skip_errors` commits good rows and parks bad ones."""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Hawb, ImportIssue
from app.services import importer as svc
from tests.test_importer import _build_workbook, _np_wins_row

TARGETS = [(date(2026, 1, 25), 100, 200)]


def _workbook() -> bytes:
    rows = [
        _np_wins_row(**{"HAWB ": "HAWB0000001", "MAWB ": "160-11112222"}),
        # malformed: 7 digits, not guessable
        _np_wins_row(**{"HAWB ": "HAWB0000002", "MAWB ": "157-3172941"}),
    ]
    return _build_workbook(rows, [], TARGETS)


def _skip(db: Session):
    return svc.import_workbook(db, _workbook(), False, False, True, "w.xlsx")


def test_space_split_mawb_is_joined():
    assert svc._normalise_mawb_no("160 1000 0023") == ("160-10000023", True)
    assert svc._normalise_mawb_no("160-10000034") == ("160-10000034", False)


def test_skip_errors_commits_good_rows_and_records_issue(db: Session):
    report = _skip(db)
    assert report.counts["hawbs_created"] == 1
    assert report.counts["issues_recorded"] == 1
    assert db.get(Hawb, "HAWB0000001") is not None
    issue = db.scalar(select(ImportIssue))
    assert (issue.hawb_no, issue.code, issue.resolved_at) == ("HAWB0000002", "MAWB_INVALID", None)
    assert issue.remarks == (
        "Second segment has 7 digits (3172941), not the required 8 — check for a dropped "
        "leading zero on the paper AWB (e.g. 157-03172941)."
    )


def test_rerun_does_not_duplicate_issues(db: Session):
    _skip(db)
    again = _skip(db)
    assert again.counts["issues_recorded"] == 0
    assert len(db.scalars(select(ImportIssue)).all()) == 1


def test_errors_without_skip_flag_still_refuse_commit(db: Session):
    report = svc.import_workbook(db, _workbook(), False, False)
    assert report.errors
    assert db.get(Hawb, "HAWB0000001") is None
    assert db.scalar(select(ImportIssue)) is None


def test_retry_with_fixed_mawb_creates_legacy_hawb_and_resolves(client, admin_h, db: Session):
    _skip(db)
    issue_id = client.get("/api/v1/import-issues", headers=admin_h).json()[0]["id"]
    r = client.post(
        f"/api/v1/import-issues/{issue_id}/retry", json={"mawb_no": "157-03172941"}, headers=admin_h
    )
    assert r.status_code == 200, r.text
    assert r.json()["resolved_at"] is not None
    hawb = db.get(Hawb, "HAWB0000002")
    assert hawb.is_legacy and hawb.mawb.mawb_no == "157-03172941"
    assert client.get("/api/v1/import-issues", headers=admin_h).json() == []


def test_retry_with_still_bad_prefix_is_422_and_stays_open(client, admin_h, db: Session):
    _skip(db)
    issue_id = client.get("/api/v1/import-issues", headers=admin_h).json()[0]["id"]
    r = client.post(
        f"/api/v1/import-issues/{issue_id}/retry", json={"mawb_no": "555-11112222"}, headers=admin_h
    )
    assert r.status_code == 422
    assert db.get(Hawb, "HAWB0000002") is None
    assert len(client.get("/api/v1/import-issues", headers=admin_h).json()) == 1


def test_dismiss_closes_issue_without_importing(client, admin_h, db: Session):
    _skip(db)
    issue_id = client.get("/api/v1/import-issues", headers=admin_h).json()[0]["id"]
    assert (
        client.post(f"/api/v1/import-issues/{issue_id}/dismiss", headers=admin_h).status_code == 200
    )
    assert db.get(Hawb, "HAWB0000002") is None
    assert client.get("/api/v1/import-issues", headers=admin_h).json() == []


def test_staff_cannot_list_issues(client, staff_h):
    assert client.get("/api/v1/import-issues", headers=staff_h).status_code == 403


def test_issue_remarks_flags_dropped_leading_zero(db: Session):
    lookups = svc._Lookups(db, svc.ImportReport(dry_run=False))
    remark = svc._issue_remarks("MAWB_INVALID", "160-9074015", "CX", lookups)
    assert remark == (
        "Second segment has 7 digits (9074015), not the required 8 — check for a dropped "
        "leading zero on the paper AWB (e.g. 160-09074015)."
    )


def test_issue_remarks_flags_known_airline_on_second_prefix(db: Session):
    lookups = svc._Lookups(db, svc.ImportReport(dry_run=False))
    airline = next(iter(lookups.airlines_by_prefix.values()))
    remark = svc._issue_remarks("MAWB_PREFIX_UNKNOWN", "049-00310170", airline.iata_code, lookups)
    assert remark == (
        f"Prefix 049 isn't seeded, but the sheet's own Airline column says "
        f"{airline.iata_code.upper()}, already seeded under prefix {airline.awb_prefix} — "
        "likely the same airline on a second prefix; verify against the paper AWB."
    )


def test_issue_remarks_none_for_genuinely_unknown_airline(db: Session):
    lookups = svc._Lookups(db, svc.ImportReport(dry_run=False))
    assert svc._issue_remarks("MAWB_PREFIX_UNKNOWN", "999-00000000", "ZZ", lookups) is None


def test_issue_remarks_none_for_unrelated_mawb_invalid(db: Session):
    lookups = svc._Lookups(db, svc.ImportReport(dry_run=False))
    # 9 digits, not 7 — not the dropped-leading-zero shape, nothing useful to say.
    assert svc._issue_remarks("MAWB_INVALID", "160-123456789", "CX", lookups) is None


def test_mawb_invalid_message_mentions_digit_count(db: Session):
    report = _skip(db)
    assert report.counts["issues_recorded"] == 1
    issue = db.scalar(select(ImportIssue))
    assert issue.message == (
        "Invalid MAWB no. '157-3172941' (second segment has 7 digits, not the required 8)"
    )
