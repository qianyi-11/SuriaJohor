"""Hard daily cap on paid APIs, enforced in our own database.

This sits in front of Google's own quota as a second lock: once today's count
reaches the cap, the call is refused before it ever leaves the server.
"""
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import ApiUsage


class QuotaExceeded(Exception):
    pass


def _today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def used_today(db: Session, service: str) -> int:
    row = db.scalar(select(ApiUsage).where(ApiUsage.service == service, ApiUsage.day == _today()))
    return row.count if row else 0


def consume(db: Session, service: str, cap: int) -> int:
    """Reserve one call. Raises QuotaExceeded when the cap is reached."""
    day = _today()
    row = db.scalar(select(ApiUsage).where(ApiUsage.service == service, ApiUsage.day == day))
    if row is None:
        row = ApiUsage(service=service, day=day, count=0)
        db.add(row)
    if row.count >= cap:
        raise QuotaExceeded(f"{service}: daily cap of {cap} reached")
    row.count += 1
    db.commit()
    return row.count
