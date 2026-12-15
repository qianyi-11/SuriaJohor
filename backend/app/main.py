"""SuriaJohor API - FastAPI entry point.

Run locally:  uvicorn app.main:app --reload --port 8000
API docs:     http://localhost:8000/docs
"""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .db import FREE_PLAN_MB, Base, SessionLocal, database_mb, engine
from .routers import core, solar
from .services.projects import upgrade_old_statuses

logging.basicConfig(level=logging.INFO)
settings = get_settings()

if settings.environment == "production" and settings.jwt_secret == type(settings).model_fields["jwt_secret"].default:
    raise RuntimeError("Set JWT_SECRET to a long random value before running in production.")


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Runs when the server starts, not on import, so tests never touch the real database.
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        upgrade_old_statuses(db)
    used = database_mb(engine)
    if used >= FREE_PLAN_MB * 0.8:
        logging.warning("Database is %.0f MB of the %d MB free plan. Clean up old test data.", used, FREE_PLAN_MB)
    yield


app = FastAPI(
    lifespan=lifespan,
    title=settings.app_name,
    version="0.1.0",
    description=(
        "Backend for SuriaJohor: AI roof scans, solar savings reports and a local installer "
        "marketplace for SMEs in Johor's industrial parks."
    ),
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(core.router)
app.include_router(solar.router)


@app.exception_handler(RequestValidationError)
async def bad_input(_: Request, exc: RequestValidationError):
    """The usual 422, without echoing the input back: a file sent to a JSON endpoint is bytes that can't be shown."""
    errors = [{k: v for k, v in e.items() if k in ("loc", "msg", "type")} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})


@app.get("/health", tags=["meta"])
def health():
    return {
        "status": "ok",
        "environment": settings.environment,
        "database": "postgres" if settings.database_url.startswith("postgres") else "sqlite",
        "google_solar": bool(settings.google_maps_api_key),
        "claude": bool(settings.anthropic_api_key),
    }
