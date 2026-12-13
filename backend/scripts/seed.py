"""Load industrial parks, real OpenStreetMap roof outlines, sample installers and demo accounts.

Usage (from backend/):
    python -m scripts.seed            # parks, roofs, installers, demo users
    python -m scripts.seed --reset    # drop and recreate all tables first
    python -m scripts.seed --demo-activity 25   # also create sample reports/quotes for the dashboard

Building outlines: © OpenStreetMap contributors, ODbL (data/osm_raw/*.json, Overpass export).
"""
from __future__ import annotations

import argparse
import json
import os
import random
import secrets
from pathlib import Path

from sqlalchemy import select

from app import tariffs
from app.auth import hash_password
from app.db import Base, SessionLocal, engine
from app.models import PROJECT_STEPS, Bill, Building, Installer, Park, QuoteRequest, Report, User
from app.services import projects
from app.services import roof as roof_service
from app.services import savings

from scripts.installers import add_real_installers

DATA = Path(__file__).resolve().parents[1] / "data" / "osm_raw"
MIN_ROOF_M2 = 300  # ignore guard houses, sheds, etc.

PARKS = [
    {"slug": "senai-airport-city", "name": "Senai Airport City", "district": "Kulai",
     "lat": 1.6021, "lng": 103.6879, "bbox": [1.5897, 103.6711, 1.6147, 103.7110], "industrial_ha": 837.6},
    {"slug": "senai-3-4", "name": "Senai 3 & 4 Industrial Area", "district": "Kulai",
     "lat": 1.6320, "lng": 103.6543, "bbox": [1.6195, 103.6431, 1.6415, 103.6609], "industrial_ha": 295.2},
    {"slug": "pasir-gudang", "name": "Pasir Gudang Industrial Area", "district": "Johor Bahru",
     "lat": 1.4647, "lng": 103.9223, "bbox": [1.4363, 103.8850, 1.4835, 103.9321], "industrial_ha": 1990.2},
    {"slug": "tanjung-langsat", "name": "Tanjung Langsat Industrial Complex", "district": "Johor Bahru",
     "lat": 1.4627, "lng": 103.9861, "bbox": [1.4425, 103.9598, 1.4827, 104.0092], "industrial_ha": 1798.5},
]

# Clearly-labelled SAMPLE installers (fictional). Replace with real installers who sign up.
INSTALLERS = [
    {"name": "Sample Installer A (Kulai)", "district": "Kulai", "seda_registered": True, "rating": 4.7,
     "projects_completed": 86, "installed_kwp": 6400, "min_kwp": 20, "max_kwp": 2000,
     "service_districts": ["Kulai", "Johor Bahru", "Pontian"],
     "description": "Industrial rooftop EPCC, metal-deck specialists."},
    {"name": "Sample Installer B (Johor Bahru)", "district": "Johor Bahru", "seda_registered": True,
     "rating": 4.5, "projects_completed": 140, "installed_kwp": 9800, "min_kwp": 30, "max_kwp": 5000,
     "service_districts": ["Johor Bahru", "Kulai", "Kota Tinggi"],
     "description": "C&I solar plus battery storage; offers zero-upfront leasing."},
    {"name": "Sample Installer C (Pasir Gudang)", "district": "Johor Bahru", "seda_registered": True,
     "rating": 4.4, "projects_completed": 52, "installed_kwp": 3100, "min_kwp": 10, "max_kwp": 800,
     "service_districts": ["Johor Bahru"], "description": "Small and mid-size factories, fast turnaround."},
    {"name": "Sample Installer D (Batu Pahat)", "district": "Batu Pahat", "seda_registered": True,
     "rating": 4.6, "projects_completed": 38, "installed_kwp": 2200, "min_kwp": 5, "max_kwp": 500,
     "service_districts": ["Batu Pahat", "Kluang", "Muar"], "description": "SME rooftop and shop lots."},
    {"name": "Sample Installer E (Skudai)", "district": "Johor Bahru", "seda_registered": False,
     "rating": 4.1, "projects_completed": 12, "installed_kwp": 450, "min_kwp": 5, "max_kwp": 200,
     "service_districts": ["Johor Bahru", "Kulai"], "description": "New local electrical contractor moving into solar."},
    {"name": "Sample Installer F (Kluang)", "district": "Kluang", "seda_registered": True, "rating": 4.3,
     "projects_completed": 27, "installed_kwp": 1500, "min_kwp": 10, "max_kwp": 1000,
     "service_districts": ["Kluang", "Kulai", "Batu Pahat"], "description": "Agri and light-industrial solar."},
]


def _rings(el: dict):
    if el.get("type") == "way" and "geometry" in el:
        yield [[p["lon"], p["lat"]] for p in el["geometry"]]


def load_buildings(db, park: Park) -> int:
    path = DATA / f"{park.slug}.json"
    if not path.exists():
        print(f"  no OSM file for {park.slug}")
        return 0
    d = json.loads(path.read_text())
    count = 0
    for el in d["elements"]:
        tags = el.get("tags", {})
        if "building" not in tags:
            continue
        for ring in _rings(el):
            if len(ring) < 4:
                continue
            area = roof_service.polygon_area_m2(ring)
            if area < MIN_ROOF_M2:
                continue
            ref = f"osm:way/{el['id']}"
            if db.scalar(select(Building.id).where(Building.source_ref == ref)):
                continue
            lat = sum(p[1] for p in ring) / len(ring)
            lng = sum(p[0] for p in ring) / len(ring)
            db.add(Building(park_id=park.id, source="osm", source_ref=ref, name=tags.get("name"),
                            lat=lat, lng=lng, footprint=ring, footprint_m2=round(area, 1),
                            existing_solar=True if tags.get("generator:source") == "solar" else None))
            count += 1
    db.commit()
    return count


def seed_users(db, installers: list[Installer]) -> None:
    password = os.environ.get("SEED_DEMO_PASSWORD", "SuriaDemo2026!")
    accounts = [
        ("sme@demo.suriajohor.my", "Demo SME (Senai factory)", "sme", None),
        ("installer@demo.suriajohor.my", "Demo Installer", "installer", installers[0].id),
        ("gov@demo.suriajohor.my", "Demo State Officer", "gov", None),
    ]
    for email, name, role, inst in accounts:
        if db.scalar(select(User).where(User.email == email)) is None:
            db.add(User(email=email, name=name, role=role, installer_id=inst, password_hash=hash_password(password)))
    db.commit()


def demo_activity(db, n: int) -> None:
    """Sample reports and quote requests so the dashboard funnel isn't empty. Marked as demo."""
    rng = random.Random(42)
    buildings = [b for b in db.scalars(select(Building).where(Building.park_id.isnot(None)))
                 if not roof_service.not_a_business(b.source_ref, b.footprint)]
    # Sample activity only ever goes to the sample installers, never to real companies.
    installers = db.scalars(select(Installer).where(Installer.is_sample)).all()
    picks = rng.sample(buildings, min(n, len(buildings)))
    for i, b in enumerate(picks):
        roof = roof_service.assess(db, b)
        if roof.max_kwp < 10:
            continue
        kwh = round(roof.max_annual_kwh / 12 * rng.uniform(0.6, 2.5), -2)
        tariff = rng.choice(["LV_GENERAL", "LV_GENERAL", "LV_TOU", "MV_GENERAL", "MV_TOU"])
        md = round(kwh / (30 * 24 * 0.55)) if tariff.startswith("MV") else None
        bill = Bill(method="demo", tariff_code=tariff, monthly_kwh=kwh, max_demand_kw=md, extracted={"demo": True})
        db.add(bill)
        db.commit()
        profile = rng.choice(["office_hours", "two_shift", "continuous"])
        res = savings.analyse(tariff, kwh, md, profile, roof.max_kwp, roof.details["monthly_kwh_per_kwp"])
        if not res.get("feasible"):
            continue
        res["assumptions"] = tariffs.assumptions()
        res["roof_method"] = roof.method
        rep = Report(public_id=secrets.token_urlsafe(6), building_id=b.id, bill_id=bill.id,
                     inputs={"tariff_code": tariff, "monthly_kwh": kwh, "max_demand_kw": md, "profile": profile,
                             "bill_id": bill.id, "demo": True},
                     results=res, recommended_kwp=res["recommended_kwp"], annual_saving_rm=res["year1"]["saving_rm"])
        db.add(rep)
        db.commit()
        if i % 2 == 0:
            inst = rng.choice(installers)
            stage = rng.choice(PROJECT_STEPS[:7])
            q = QuoteRequest(report_id=rep.id, installer_id=inst.id, contact_name="Demo contact",
                             contact_phone="+60 12-000 0000", company="Demo SME Sdn Bhd",
                             message="Sample quote request (demo data)", status="requested")
            db.add(q)
            db.commit()
            for step in PROJECT_STEPS[:PROJECT_STEPS.index(stage) + 1]:
                projects.move(q, step)
            db.commit()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true")
    ap.add_argument("--demo-activity", type=int, default=0)
    args = ap.parse_args()
    if args.reset:
        Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    db = SessionLocal()
    try:
        for p in PARKS:
            park = db.scalar(select(Park).where(Park.slug == p["slug"]))
            if park is None:
                park = Park(**p)
                db.add(park)
                db.commit()
            n = load_buildings(db, park)
            print(f"{park.name}: +{n} roofs")
        if not db.scalar(select(Installer.id)):
            db.add_all(Installer(is_sample=True, **i) for i in INSTALLERS)
            db.commit()
        installers = db.scalars(select(Installer).order_by(Installer.id)).all()
        seed_users(db, installers)
        print(f"Real installers: +{add_real_installers(db)}")
        print("Assessing roofs (footprint estimate + PVGIS yield)...")
        for b in db.scalars(select(Building).where(Building.park_id.isnot(None))).all():
            roof_service.assess(db, b)
        if args.demo_activity:
            demo_activity(db, args.demo_activity)
            print(f"Demo activity: {args.demo_activity} sample reports requested")
        print("Done.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
