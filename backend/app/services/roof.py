"""Roof solar potential: Google Solar API when available, footprint estimate otherwise.

Each building is assessed once and stored, so the paid API is never called
twice for the same roof.
"""
from __future__ import annotations

import json
import logging
import math
from functools import lru_cache
from pathlib import Path

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import tariffs as T
from ..config import get_settings
from ..models import Building, Report, RoofAssessment
from . import pvgis
from .usage_guard import QuotaExceeded, consume

log = logging.getLogger(__name__)
OSM_DATA = Path(__file__).resolve().parents[2] / "data" / "osm_raw"
HOMES = {"house", "detached", "semidetached_house", "terrace", "residential", "apartments", "bungalow"}
GOOGLE_SOLAR_URL = "https://solar.googleapis.com/v1/buildingInsights:findClosest"


def polygon_area_m2(coords: list[list[float]]) -> float:
    """Area of a [lng, lat] ring in square metres (local equirectangular projection)."""
    if not coords or len(coords) < 3:
        return 0.0
    lat0 = sum(c[1] for c in coords) / len(coords)
    kx = 111_320 * math.cos(math.radians(lat0))
    ky = 110_574
    pts = [(c[0] * kx, c[1] * ky) for c in coords]
    s = 0.0
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def looks_like_tank(ring: list[list[float]] | None) -> bool:
    """True for a near-perfect circle: oil and water storage tanks are mapped as buildings too.

    A circle scores 1 and a square 0.79. Every outline OpenStreetMap tags as a storage tank in our parks
    scores above 0.98, and the roundest real building scores 0.84.
    """
    if not ring or len(ring) < 9:
        return False
    kx = 111_320 * math.cos(math.radians(ring[0][1]))
    pts = [(x * kx, y * 110_574) for x, y in ring]
    around = sum(math.dist(a, b) for a, b in zip(pts, pts[1:] + pts[:1]))
    return 4 * math.pi * polygon_area_m2(ring) > 0.93 * around ** 2


@lru_cache
def home_refs() -> frozenset[str]:
    """Outlines that OpenStreetMap labels as homes."""
    return frozenset(f"osm:way/{el['id']}" for path in OSM_DATA.glob("*.json")
                     for el in json.loads(path.read_text(encoding="utf-8"))["elements"]
                     if el["type"] == "way" and el.get("tags", {}).get("building") in HOMES)


def not_a_business(source_ref: str | None, ring: list[list[float]] | None) -> bool:
    return source_ref in home_refs() or looks_like_tank(ring)


def hidden_ids(db: Session, park_id: int | None = None) -> list[int]:
    """Homes and storage tanks, to leave out of the roof lists and totals. They stay in the database."""
    q = select(Building.id, Building.source_ref, Building.footprint)
    if park_id is not None:
        q = q.where(Building.park_id == park_id)
    return [i for i, ref, ring in db.execute(q) if not_a_business(ref, ring)]


def avoided_rm_per_kwh() -> float:
    """What one solar kWh used on site saves at the LV General tariff."""
    lv = T.TARIFFS["LV_GENERAL"]
    return lv["energy_rm_kwh"] + lv["capacity_rm_kwh"] + lv["network_rm_kwh"] + T.AFA_RM_KWH


def park_potential(db: Session, park_id: int) -> dict:
    """Untapped solar in one park: every business roof without solar, fully covered, all used on site."""
    hidden = hidden_ids(db, park_id)
    roofs, kwp, kwh = db.execute(
        select(func.count(RoofAssessment.id), func.coalesce(func.sum(RoofAssessment.max_kwp), 0),
               func.coalesce(func.sum(RoofAssessment.max_annual_kwh), 0))
        .join(Building, Building.id == RoofAssessment.building_id)
        .where(Building.park_id == park_id, Building.existing_solar.isnot(True), Building.id.notin_(hidden))).one()
    existing = db.scalar(select(func.count(Building.id)).where(
        Building.park_id == park_id, Building.existing_solar.is_(True), Building.id.notin_(hidden))) or 0
    return {
        "roofs": roofs, "existing_solar": existing,
        "untapped_mwp": round(kwp / 1000, 2),
        "untapped_gwh_per_year": round(kwh / 1e6, 2),
        "saving_rm_per_year": round(kwh * avoided_rm_per_kwh()),
        "co2_tonnes_per_year": round(kwh * T.GRID_EF_KG_PER_KWH / 1000),
    }


def _km(a: Building, b: Building) -> float:
    dy = (a.lat - b.lat) * 111.32
    dx = (a.lng - b.lng) * 111.32 * math.cos(math.radians(a.lat))
    return math.hypot(dx, dy)


def neighbours(db: Session, b: Building, reach_km: float = 1.0) -> dict:
    """How this roof compares with the other business roofs in its park, and what is around it."""
    hidden = set(hidden_ids(db, b.park_id))
    rows = db.execute(
        select(Building, RoofAssessment.max_kwp, RoofAssessment.max_annual_kwh)
        .join(RoofAssessment, RoofAssessment.building_id == Building.id)
        .where(Building.park_id == b.park_id)).all()
    rows = [(o, kwp or 0, kwh or 0) for o, kwp, kwh in rows if o.id not in hidden]
    mine = next((kwp for o, kwp, _ in rows if o.id == b.id), None)
    rank = 1 + sum(1 for o, kwp, _ in rows if o.id != b.id and kwp > (mine or 0)) if mine is not None else None
    near = [(o, kwp, kwh) for o, kwp, kwh in rows if o.id != b.id and _km(b, o) <= reach_km]
    near_ids = [o.id for o, _, _ in near]
    reported = db.scalar(select(func.count(func.distinct(Report.building_id)))
                         .where(Report.building_id.in_(near_ids))) if near_ids else 0
    free = [(kwp, kwh) for o, kwp, kwh in near if not o.existing_solar]
    return {
        "park_roofs": len(rows),
        "rank": rank,
        "top_percent": max(1, math.ceil(rank / len(rows) * 100)) if rank else None,
        "reach_km": reach_km,
        "near_roofs": len(near),
        "near_with_solar": sum(1 for o, _, _ in near if o.existing_solar),
        "near_with_report": reported or 0,
        "near_untapped_mwp": round(sum(k for k, _ in free) / 1000, 2),
        "near_saving_rm_per_year": round(sum(h for _, h in free) * avoided_rm_per_kwh()),
    }


def score_for(max_kwp: float) -> str:
    if max_kwp >= 150:
        return "high"
    if max_kwp >= 40:
        return "medium"
    return "low"


def _footprint_estimate(b: Building) -> dict:
    area = b.footprint_m2 or polygon_area_m2(b.footprint or [])
    usable = area * T.USABLE_ROOF_SHARE
    panels = int(usable / T.PANEL_AREA_M2)
    kwp = panels * T.PANEL_WATT / 1000
    return {"method": "footprint_estimate", "usable_area_m2": usable, "max_panels": panels,
            "max_kwp": kwp, "imagery_quality": None,
            "details": {"footprint_m2": round(area, 1), "usable_share": T.USABLE_ROOF_SHARE,
                        "note": "Estimated from building outline; confirm on site."}}


def _google_solar(db: Session, b: Building) -> dict | None:
    s = get_settings()
    if not s.google_maps_api_key:
        return None
    try:
        consume(db, "google_solar_building_insights", s.google_solar_daily_cap)
    except QuotaExceeded as e:
        log.warning("%s - falling back to footprint estimate", e)
        return None
    params = {"location.latitude": b.lat, "location.longitude": b.lng,
              "requiredQuality": "BASE", "key": s.google_maps_api_key}
    try:
        r = httpx.get(GOOGLE_SOLAR_URL, params=params, timeout=30)
        if r.status_code == 404:
            return None  # no coverage for this building
        r.raise_for_status()
        d = r.json()
    except httpx.HTTPError as e:
        log.warning("Google Solar API error: %s", e)
        return None
    sp = d.get("solarPotential", {})
    panels = int(sp.get("maxArrayPanelsCount", 0))
    panel_w = float(sp.get("panelCapacityWatts", T.PANEL_WATT))
    segments = [
        {"pitch_deg": seg.get("pitchDegrees"), "azimuth_deg": seg.get("azimuthDegrees"),
         "area_m2": seg.get("stats", {}).get("areaMeters2")}
        for seg in sp.get("roofSegmentStats", [])
    ]
    return {"method": "google_solar", "usable_area_m2": float(sp.get("maxArrayAreaMeters2", 0)),
            "max_panels": panels, "max_kwp": panels * panel_w / 1000,
            "imagery_quality": d.get("imageryQuality"),
            "details": {"roof_segments": segments, "imagery_date": d.get("imageryDate"),
                        "max_sunshine_hours_per_year": sp.get("maxSunshineHoursPerYear"),
                        "panel_capacity_w": panel_w}}


def assess(db: Session, b: Building, refresh: bool = False) -> RoofAssessment:
    if b.roof is not None and not refresh:
        return b.roof
    result = _google_solar(db, b) or _footprint_estimate(b)
    y = pvgis.monthly_yield(b.lat, b.lng)
    annual = y["annual_kwh_per_kwp"]
    details = dict(result["details"])
    details["monthly_kwh_per_kwp"] = y["monthly_kwh_per_kwp"]
    details["yield_source"] = y["source"]
    values = dict(
        method=result["method"], usable_area_m2=round(result["usable_area_m2"], 1),
        max_panels=result["max_panels"], max_kwp=round(result["max_kwp"], 1),
        yield_kwh_per_kwp=annual, max_annual_kwh=round(result["max_kwp"] * annual),
        score=score_for(result["max_kwp"]), imagery_quality=result["imagery_quality"], details=details,
    )
    if b.roof is None:
        roof = RoofAssessment(building_id=b.id, **values)
        db.add(roof)
    else:
        roof = b.roof
        for k, v in values.items():
            setattr(roof, k, v)
    db.commit()
    db.refresh(roof)
    return roof
