"""Copy every row from the local SQLite file into the database in DATABASE_URL (Supabase).

The SQLite file is opened read-only, so it is never changed. The copy stops before writing
anything if the target already has data, so it can't create duplicates.

Usage (from backend/, after putting the Supabase address in backend/.env):
    python -m scripts.copy_to_supabase                      # copies ./suriajohor.db
    python -m scripts.copy_to_supabase --source other.db
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import create_engine, func, inspect, select, text

from app import models  # noqa: F401  (registers every table on Base.metadata)
from app.db import Base, engine as target

BATCH = 500


def _fix(value):
    # SQLite keeps times without a zone; they were written as UTC, so say so.
    if isinstance(value, datetime) and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def copy(source_path: Path) -> dict[str, int]:
    if not source_path.exists():
        sys.exit(f"Not found: {source_path}")
    if target.url.get_backend_name() == "sqlite" and Path(target.url.database or "").resolve() == source_path.resolve():
        sys.exit("DATABASE_URL still points at the same SQLite file. Put the Supabase address in backend/.env first.")

    source = create_engine(f"sqlite:///file:{source_path.resolve().as_posix()}?mode=ro&uri=true")
    source_cols = {t: {c["name"] for c in inspect(source).get_columns(t)} for t in inspect(source).get_table_names()}

    Base.metadata.create_all(target)
    with target.connect() as conn:
        busy = [t.name for t in Base.metadata.sorted_tables
                if conn.execute(select(func.count()).select_from(t)).scalar()]
    if busy:
        sys.exit(f"Stopped, nothing copied: the target already has data in {', '.join(busy)}.")

    copied: dict[str, int] = {}
    with source.connect() as src, target.begin() as dst:  # one transaction: all or nothing
        for table in Base.metadata.sorted_tables:  # parents before children
            if table.name not in source_cols:
                continue
            cols = [c for c in table.columns if c.name in source_cols[table.name]]
            rows = [{k: _fix(v) for k, v in r._mapping.items()} for r in src.execute(select(*cols))]
            for i in range(0, len(rows), BATCH):
                dst.execute(table.insert(), rows[i:i + BATCH])
            copied[table.name] = len(rows)
            # Postgres hands out new ids from a counter; move it past the copied ids.
            if dst.dialect.name == "postgresql" and "id" in table.columns and rows:
                dst.execute(text(f"SELECT setval(pg_get_serial_sequence('{table.name}', 'id'), "
                                 f"(SELECT MAX(id) FROM {table.name}))"))
    return copied


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--source", default="suriajohor.db", help="SQLite file to copy from (default: suriajohor.db)")
    args = p.parse_args()
    print(f"Copying {args.source} -> {target.url.render_as_string(hide_password=True)}")
    for name, n in copy(Path(args.source)).items():
        print(f"  {name:<18} {n:>6} rows")
    print("Done. Check it with: python -m scripts.db_usage")


if __name__ == "__main__":
    main()
