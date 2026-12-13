"""Add sample members to one park's group quote, so the group buying demo does not start from zero.

Uses sample reports that already exist (made by seed.py --demo-activity) and marks every member as a sample.
Safe to run again: a report that already joined is skipped.

    python -m scripts.demo_group                      # 4 small factories in Senai Airport City
    python -m scripts.demo_group --park tanjung-langsat --n 3
"""
from __future__ import annotations

import argparse

from sqlalchemy import select

from app.db import Base, SessionLocal, engine
from app.models import Building, GroupMember, Park, Report
from app.services import groups


def add_sample_members(db, park_slug: str = "senai-airport-city", n: int = 4, max_kwp: float = 200) -> int:
    """Join the n smallest sample reports (one per roof, up to max_kwp) to the park's group."""
    park = db.scalar(select(Park).where(Park.slug == park_slug))
    if park is None:
        raise SystemExit(f"No park {park_slug!r}")
    reports = db.scalars(select(Report).join(Building, Building.id == Report.building_id)
                         .where(Building.park_id == park.id, Report.recommended_kwp <= max_kwp)
                         .order_by(Report.recommended_kwp)).all()
    added, roofs = 0, set()
    for r in reports:
        if len(roofs) >= n or not (r.inputs or {}).get("demo") or r.building_id in roofs:
            continue
        roofs.add(r.building_id)  # the same n roofs every run, so running again adds nothing
        if db.scalar(select(GroupMember.id).where(GroupMember.report_id == r.id)) is None:
            groups.join(db, r, is_sample=True)
            added += 1
    db.commit()
    return added


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--park", default="senai-airport-city")
    ap.add_argument("--n", type=int, default=4)
    args = ap.parse_args()
    Base.metadata.create_all(engine)  # the group tables, if the server has not started since they were added
    with SessionLocal() as db:
        print(f"Added {add_sample_members(db, args.park, args.n)} sample members to {args.park}")


if __name__ == "__main__":
    main()
