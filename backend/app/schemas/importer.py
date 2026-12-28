from pydantic import BaseModel, Field


class ImportCounts(BaseModel):
    hawbs_created: int
    hawbs_updated: int
    hawbs_skipped_in_app: int
    mawbs_created: int
    hawbs_skipped_existing: int
    rows_skipped_blank: int
    inquiries_created: int
    inquiries_skipped_existing: int
    inquiries_skipped_other_year: int
    targets_upserted: int
    customers_created: int
    parties_created: int
    airports_created: int
    products_created: int
    aes_created: int
    issues_recorded: int


class ImportErrorRow(BaseModel):
    sheet: str
    row: int
    code: str
    message: str


class ImportWarningRow(BaseModel):
    sheet: str
    row: int
    code: str
    message: str


class ImportFixRow(BaseModel):
    """`from_` because `from` is a Python keyword; serializes as `"from"` (07 §5)."""

    sheet: str
    row: int
    field: str
    from_: str = Field(serialization_alias="from")
    to: str


class ImportChangeRow(BaseModel):
    """One field a re-import overwrote on an existing legacy HAWB."""

    hawb_no: str
    field: str
    from_: str = Field(serialization_alias="from")
    to: str


class ImportReportOut(BaseModel):
    dry_run: bool
    detected_year: int | None
    counts: ImportCounts
    checks: dict[str, str]
    errors: list[ImportErrorRow]
    warnings: list[ImportWarningRow]
    fixes: list[ImportFixRow]
    changes: list[ImportChangeRow]
