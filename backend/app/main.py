"""SuriaJohor API - FastAPI entry point.

Run locally:  uvicorn app.main:app --reload --port 8000
API docs:     http://localhost:8000/docs
"""
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import Base, engine
from .routers import core, solar

logging.basicConfig(level=logging.INFO)
settings = get_settings()

if settings.environment == "production" and settings.jwt_secret == type(settings).model_fields["jwt_secret"].default:
    raise RuntimeError("Set JWT_SECRET to a long random value before running in production.")

Base.metadata.create_all(engine)

app = FastAPI(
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


@app.get("/health", tags=["meta"])
def health():
    return {
        "status": "ok",
        "environment": settings.environment,
        "database": "postgres" if settings.database_url.startswith("postgres") else "sqlite",
        "google_solar": bool(settings.google_maps_api_key),
        "claude": bool(settings.anthropic_api_key),
    }
