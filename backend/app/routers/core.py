"""Auth, parks, buildings and roofs."""
import math

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from ..auth import DEMO_ACCOUNTS, create_token, current_user, require_role, verify_password
from ..config import get_settings
from ..db import get_db
from ..models import Building, Park, User
from ..schemas import BuildingOut, DemoLoginIn, LocateIn, LoginIn, ParkOut, RoofOut, SearchHit, TokenOut, UserOut
from ..services import groups
from ..services import roof as roof_service
from ..services import search as search_service

router = APIRouter()


# ---------- auth ----------
@router.post("/auth/login", response_model=TokenOut, tags=["auth"])
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower().strip()))
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "Wrong email or password")
    return TokenOut(access_token=create_token(user), user=UserOut.model_validate(user))


@router.post("/auth/demo", response_model=TokenOut, tags=["auth"])
def demo_login(body: DemoLoginIn, db: Session = Depends(get_db)):
    """Sign in as the demo installer or demo state officer in one click, so judges can try each role."""
    if not get_settings().demo_login:
        raise HTTPException(404, "Demo login is off")
    user = db.scalar(select(User).where(User.email == DEMO_ACCOUNTS[body.role]))
    if user is None:
        raise HTTPException(404, "Demo account not set up")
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
    p = roof_service.park_potential(db, park.id)
    return {
        "park": ParkOut.model_validate(park).model_dump(),
        "roofs_assessed": p["roofs"],
        "roofs_with_existing_solar": p["existing_solar"],
        "untapped_mwp": p["untapped_mwp"],
        "untapped_gwh_per_year": p["untapped_gwh_per_year"],
        # Value of the untapped solar if used on site at the LV General avoided rate.
        "potential_saving_rm_per_year": p["saving_rm_per_year"],
        "co2_tonnes_per_year": p["co2_tonnes_per_year"],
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


@router.get("/buildings/{building_id}/neighbours", tags=["buildings"])
def building_neighbours(building_id: int, db: Session = Depends(get_db)):
    """How this roof ranks in its park, and the business roofs within 1 km of it."""
    b = _building(db, building_id)
    if b.roof is None:
        roof_service.assess(db, b)
    out = roof_service.neighbours(db, b)
    if b.park_id:
        g = groups.summary(db, b.park_id)
        out |= {"group_members": g["members"], "group_mwp": round(g["total_kwp"] / 1000, 3)}
    return out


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


@router.get("/search", response_model=list[SearchHit], tags=["buildings"])
def search(q: str = Query(min_length=2, max_length=500), db: Session = Depends(get_db)):
    """Find roofs by company name, place or road, coordinates, or a Google Maps link."""
    q = q.strip()
    parks = db.scalars(select(Park)).all()

    def hit(kind: str, label: str, lat: float, lng: float, b: Building | None) -> SearchHit:
        # A place with no roof is still shown if it is inside one of our parks.
        park = next((p for p in parks if p.id == b.park_id), None) if b else             next((p for p in parks if p.bbox[0] <= lat <= p.bbox[2] and p.bbox[1] <= lng <= p.bbox[3]), None)
        return SearchHit(kind=kind, label=label, lat=lat, lng=lng, building_id=b.id if b else None,
                         building_name=b.name if b else None, park_slug=park.slug if park else None)

    text = search_service.expand(q) if search_service.is_short_link(q) else q
    point = search_service.point_in(text)
    if point:
        return [hit("point", f"{point[0]:.5f}, {point[1]:.5f}", *point, search_service.building_at(db, *point))]
    if text.startswith(("http://", "https://")):
        return []  # a link without a place in it
    # A park name ("Pasir Gudang", "Senai Airport City") goes to the park itself first.
    words = q.lower()
    out = [SearchHit(kind="park", label=f"{p.name} ({p.district})", lat=p.lat, lng=p.lng, building_id=None,
                     building_name=None, park_slug=p.slug)
           for p in parks if len(words) >= 4 and (words in p.name.lower() or p.name.lower() in words)]
    out += [hit("roof", b.name or "", b.lat, b.lng, b) for b in search_service.named(db, q)]
    for label, lat, lng in search_service.places(q):
        out.append(hit("place", label, lat, lng, search_service.building_at(db, lat, lng)))
    return out
