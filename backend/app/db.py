from collections.abc import Iterator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings

settings = get_settings()


def normalize_url(url: str) -> str:
    """Supabase gives 'postgresql://...' (or 'postgres://...'). SQLAlchemy reads that as the old
    psycopg2 driver, which we don't install, so point it at psycopg 3 instead."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def make_engine(url: str):
    url = normalize_url(url)
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False}, pool_pre_ping=True)
    # Supabase free plan: few connections. Keep the pool small so we never hit its limit.
    return create_engine(url, pool_pre_ping=True, pool_size=3, max_overflow=2, pool_recycle=300)


FREE_PLAN_MB = 500  # Supabase free plan database size


def database_mb(eng) -> float:
    """Size of the database in MB (Postgres: whole database; SQLite: the file)."""
    with eng.connect() as conn:
        if eng.dialect.name == "postgresql":
            size = conn.execute(text("SELECT pg_database_size(current_database())")).scalar()
        else:
            size = conn.execute(text(
                "SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()")).scalar()
    return (size or 0) / 1_000_000


engine = make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
