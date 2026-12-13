"""Project steps after a quote request: moving a project on, and upgrading the old five statuses."""
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import CLOSED, PROJECT_STEPS, QuoteRequest, QuoteUpdate

# The first version had five statuses. Map each to the nearest step of the project tracker.
OLD_TO_NEW = {"new": "requested", "contacted": "requested", "quoted": "proposal", "won": "signed", "lost": CLOSED}
SIGNED_OR_LATER = PROJECT_STEPS[PROJECT_STEPS.index("signed"):]


def move(q: QuoteRequest, stage: str, note: str | None = None) -> None:
    """Set the project's step and log it with today's date. Saving the same step again only adds a note.
    The caller commits."""
    note = (note or "").strip() or None
    if stage == q.status and note is None and q.updates:
        return
    q.status = stage
    q.updates.append(QuoteUpdate(stage=stage, note=note))


def upgrade_old_statuses(db: Session) -> int:
    """Map old statuses to steps and give every project a first timeline entry. Safe to run again."""
    changed = 0
    for q in db.scalars(select(QuoteRequest)).all():
        if q.status in OLD_TO_NEW:
            q.status = OLD_TO_NEW[q.status]
            changed += 1
        if not q.updates:
            q.updates.append(QuoteUpdate(stage="requested", created_at=q.created_at))
            if q.status != "requested":
                q.updates.append(QuoteUpdate(stage=q.status, created_at=q.created_at))
            changed += 1
    if changed:
        db.commit()
    return changed
