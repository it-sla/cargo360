from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings
from app.errors import AppError

engine = create_engine(get_settings().DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _duplicate_error(error: IntegrityError, table: str | None) -> AppError | None:
    constraint = getattr(error.orig.diag, "constraint_name", None) or ""
    prefix = f"uq_{table}_"
    if table and constraint.startswith(prefix):
        field = constraint[len(prefix) :]
        return AppError(409, "NAME_DUPLICATE", f"A record with this {field} already exists", field)
    return None


@contextmanager
def transaction(db: Session, table: str | None = None) -> Iterator[None]:
    """One write endpoint = one transaction: commit on success, roll back on any error.

    Pass `table` to turn a unique-constraint violation on it into 409 NAME_DUPLICATE.
    """
    try:
        yield
        db.commit()
    except IntegrityError as error:
        db.rollback()
        raise (_duplicate_error(error, table) or error) from error
    except BaseException:
        db.rollback()
        raise
