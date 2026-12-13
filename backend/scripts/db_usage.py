"""Show how much of the Supabase free plan the database uses.

Free plan (checked Dec 2026): 500 MB database, 5 GB egress a month, pauses after 7 days unused.
Egress (data sent out) is only shown in the Supabase dashboard, under Usage.

Usage (from backend/):
    python -m scripts.db_usage
"""
from __future__ import annotations

from sqlalchemy import func, select

from app import models  # noqa: F401  (registers every table on Base.metadata)
from app.db import FREE_PLAN_MB, Base, database_mb, engine


def main() -> None:
    used = database_mb(engine)
    with engine.connect() as conn:
        print(f"Database: {engine.url.render_as_string(hide_password=True)}")
        for t in Base.metadata.sorted_tables:
            n = conn.execute(select(func.count()).select_from(t)).scalar()
            print(f"  {t.name:<18} {n:>6} rows")
    pct = used / FREE_PLAN_MB * 100
    print(f"\nSize: {used:.1f} MB of {FREE_PLAN_MB} MB free ({pct:.1f}%)")
    if pct >= 80:
        print("WARNING: close to the free limit. Delete old test reports before adding more.")
    else:
        print("OK: well inside the free limit.")


if __name__ == "__main__":
    main()
