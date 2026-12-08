"""Auth, parks, buildings and roofs."""
import math

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from .. import tariffs
from ..auth import create_token, current_user, require_role, verify_password
from ..db import get_db
from ..models import Building, Park, RoofAssessment, User
from ..schemas import BuildingOut, LocateIn, LoginIn, ParkOut, RoofOut, TokenOut, UserOut
from ..services import roof as roof_service

router = APIRouter()


# ---------- auth ----------
@router.post("/auth/login", response_model=TokenOut, tags=["auth"])
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower().strip()))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Wrong email or password")
    return TokenOut(access_token=create_token(user), user=UserOut.model_validate(user))


@router.get("/auth/me", response_model=UserOut, tags=["auth"])
def me(user: User = Depends(current_user)):
    return user


# ---------- parks ----------
@router.get("/parks", response_model=list[ParkOut], tags=["parks"])
def list_parks(db: Session = Depends(get_db)):
    return db.scalars(select(Park).order_by(Park.name)).all()


def _park(db: Session, slug: str) -> Park:
    park = db.scalar(select(Park).where(Park.slug == slug))
    if park is None:
        raise HTTPException(404, "Industrial park not found")
    return park


@router.get("/parks/{slug}/buildings.geojson", tags=["parks"])
def park_buildings_geojson(slug: str, db: Session = Depends(get_db)):
    """Every roof in the park as GeoJSON, coloured by solar score on the map.

    Homes and storage tanks are marked as hidden: the map leaves them out, but the 3D view still shows
    them next to a factory.
    """
    park = _park(db, slug)
    rows = db.scalars(
        select(Building).where(Building.park_id == park.id).options(selectinload(Building.roof))
    ).all()
    features = []
    for b in rows:
        if not b.footprint:
            continue
        r = b.roof
        features.append({
            "type": "Feature",
            "id": b.id,
            "geometry": {"type": "Polygon", "coordinates": [b.footprint]},
            "properties": {
                "id": b.id, "name": b.name, "footprint_m2": round(b.footprint_m2 or 0),
                "existing_solar": b.existing_solar,
                "score": "existing" if b.existing_solar else (r.score if r else "unknown"),
                "max_kwp": r.max_kwp if r else None,
                "max_annual_kwh": r.max_annual_kwh if r else None,
                "method": r.method if r else None,
                "hidden": roof_service.not_a_business(b.source_ref, b.footprint),
            },
        })
    return {"type": "FeatureCollection", "features": features,
            "attribution": "Building outlines © OpenStreetMap contributors (ODbL)"}


@router.get("/parks/{slug}/summary", tags=["parks"])
def park_summary(slug: str, db: Session = Depends(get_db)):
    park = _park(db, slug)
    hidden = roof_service.hidden_ids(db, park.id)
    q = (select(func.count(RoofAssessment.id), func.coalesce(func.sum(RoofAssessment.max_kwp), 0),
                func.coalesce(func.sum(RoofAssessment.max_annual_kwh), 0))
         .join(Building, Building.id == RoofAssessment.building_id)
         .where(Building.park_id == park.id, Building.existing_solar.isnot(True), Building.id.notin_(hidden)))
    roofs, kwp, kwh = db.execute(q).one()
    existing = db.scalar(select(func.count(Building.id)).where(Building.park_id == park.id,
                                                               Building.existing_solar.is_(True)))
    # Value of the untapped solar if used on site at the LV General avoided rate.
    lv = tariffs.TARIFFS["LV_GENERAL"]
    avoided = lv["energy_rm_kwh"] + lv["capacity_rm_kwh"] + lv["network_rm_kwh"] + tariffs.AFA_RM_KWH
    return {
        "park": ParkOut.model_validate(park).model_dump(),
        "roofs_assessed": roofs,
        "roofs_with_existing_solar": existing,
        "untapped_mwp": round(kwp / 1000, 2),
        "untapped_gwh_per_year": round(kwh / 1e6, 2),
        "potential_saving_rm_per_year": round(kwh * avoided),
        "co2_tonnes_per_year": round(kwh * tariffs.GRID_EF_KG_PER_KWH / 1000),
        "note": "Upper bound: every assessed roof fully covered and all solar used on site.",
    }


# ---------- buildings ----------
def _building(db: Session, building_id: int) -> Building:
    b = db.get(Building, building_id, options=[selectinload(Building.roof)])
    if b is None:
        raise HTTPException(404, "Building not found")
    return b


@router.get("/buildings/{building_id}", response_model=BuildingOut, tags=["buildings"])
def get_building(building_id: int, db: Session = Depends(get_db)):
    b = _building(db, building_id)
    if b.roof is None:
        roof_service.assess(db, b)
        db.refresh(b)
    return b


@router.post("/buildings/{building_id}/assess", response_model=RoofOut, tags=["buildings"])
def reassess(building_id: int, db: Session = Depends(get_db),
             _: User = Depends(require_role("gov", "installer"))):
    """Re-run the roof scan (uses one Google Solar API call if a key is set)."""
    return roof_service.assess(db, _building(db, building_id), refresh=True)


@router.post("/buildings/locate", response_model=BuildingOut, tags=["buildings"])
def locate(body: LocateIn, db: Session = Depends(get_db)):
    """Find the building at a clicked point or searched address."""
    # Cheap bounding-box prefilter, then nearest centroid within ~80 m.
    d = 0.0008
    rows = db.scalars(select(Building).where(Building.lat.between(body.lat - d, body.lat + d),
                                             Building.lng.between(body.lng - d, body.lng + d))).all()
    rows = [b for b in rows if not roof_service.not_a_business(b.source_ref, b.footprint)]
    if rows:
        def dist(b: Building) -> float:
            return math.hypot((b.lat - body.lat), (b.lng - body.lng) * math.cos(math.radians(body.lat)))
        best = min(rows, key=dist)
        if best.roof is None:
            roof_service.assess(db, best)
            db.refresh(best)
        return best
    # Not in our map yet: create it, and let the Google Solar API find the roof if configured.
    b = Building(source="user", lat=body.lat, lng=body.lng)
    db.add(b)
    db.commit()
    roof = roof_service.assess(db, b)
    if roof.method != "google_solar":
        db.delete(roof)
        db.delete(b)
        db.commit()
        raise HTTPException(404, "No building outline here yet. Pick a roof on the map instead.")
    db.refresh(b)
    return b
