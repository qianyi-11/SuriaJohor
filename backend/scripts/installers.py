"""Real solar installers that serve Johor's factories, and a safe way to add them.

Every fact here comes from a public source checked on 13 Dec 2026: SEDA's 2026
directory of Registered PV Service Providers, the company's own website, or news.
No ratings or project counts are made up:
  projects_completed / installed_kwp = the Johor factory jobs a source names (0 = none named);
  min_kwp / max_kwp = only where the company publishes a range (else no limit).
Quote requests in SuriaJohor are saved here only; the companies are not contacted.

Usage (adds missing installers by name, points the demo installer login at a sample installer):
    python -m scripts.installers
"""
from __future__ import annotations

from sqlalchemy import select

NO_LIMIT = 1_000_000.0

REAL_INSTALLERS = [
    {"name": "Solarvest", "district": "Johor Bahru", "seda_registered": True,
     "projects_completed": 3, "installed_kwp": 1470.6, "min_kwp": 0, "max_kwp": NO_LIMIT,
     "service_districts": ["Johor Bahru"],
     "description": "Bursa-listed C&I solar company with a Johor Bahru office. Johor factory roofs include "
                    "Senai (628 kWp) and Ulu Tiram (352 kWp). Offers financing and battery storage."},
    {"name": "Samaiden", "district": "Batu Pahat", "seda_registered": True,
     "projects_completed": 1, "installed_kwp": 39000, "min_kwp": 0, "max_kwp": NO_LIMIT,
     "service_districts": ["Batu Pahat"],
     "description": "Bursa-listed solar EPCC with a Batu Pahat branch. Built 39 MWp of rooftop solar across "
                    "six Ramatex textile sites in Johor. Offers PPA and battery storage."},
    {"name": "Plus Xnergy", "district": "Johor Bahru", "seda_registered": True,
     "projects_completed": 1, "installed_kwp": 0, "min_kwp": 0, "max_kwp": NO_LIMIT,
     "service_districts": ["Johor Bahru"],
     "description": "C&I solar and battery storage, with a branch in Masai. Did a factory rooftop for AJIYA in "
                    "Segamat. Offers zero-upfront PPA."},
    {"name": "SS Solar (Swee Seng Electrical Engineering)", "district": "Johor Bahru", "seda_registered": True,
     "projects_completed": 2, "installed_kwp": 442.8, "min_kwp": 0, "max_kwp": NO_LIMIT,
     "service_districts": ["Johor Bahru"],
     "description": "Johor Bahru electrical contractor since 1985. Factory, office and retail rooftops, "
                    "including a 376 kWp factory roof in Johor. Buy or PPA."},
    {"name": "Amiya Energy", "district": "Johor Bahru", "seda_registered": True,
     "projects_completed": 2, "installed_kwp": 568.7, "min_kwp": 0, "max_kwp": NO_LIMIT,
     "service_districts": ["Johor Bahru"],
     "description": "Johor Bahru solar company for factories and warehouses. Did a 508 kWp industrial roof in "
                    "Kempas. Buy, instalment, lease or zero-upfront PPA."},
    {"name": "ERS Energy", "district": "Johor Bahru", "seda_registered": True,
     "projects_completed": 0, "installed_kwp": 0, "min_kwp": 50, "max_kwp": 5000,
     "service_districts": ["Johor Bahru"],
     "description": "National C&I solar company with a Johor Bahru branch. Rooftop and ground systems from "
                    "50 kWp to 5 MWp. Cash, green loan, PPA or lease; battery storage."},
    {"name": "Quantum Renewable Energy", "district": "Kulai", "seda_registered": True,
     "projects_completed": 0, "installed_kwp": 0, "min_kwp": 0, "max_kwp": NO_LIMIT,
     "service_districts": ["Kulai"],
     "description": "Johor solar company with an office in Senai. Commercial and industrial roof-mount solar "
                    "and battery storage."},
]


def add_real_installers(db) -> int:
    """Add any missing real installer (matched by name). Returns how many were added."""
    from app.models import Installer

    added = 0
    for spec in REAL_INSTALLERS:
        if db.scalar(select(Installer).where(Installer.name == spec["name"])) is None:
            db.add(Installer(is_sample=False, rating=0, **spec))
            added += 1
    db.commit()
    link_demo_installer(db)
    return added


# Anyone can sign in as the demo installer in one click, so it must never see a real company's leads.
DEMO_INSTALLER = "Sample Installer B (Johor Bahru)"


def link_demo_installer(db) -> None:
    """Point the demo installer login at a clearly-labelled sample installer."""
    from app.models import Installer, User

    sample = db.scalar(select(Installer).where(Installer.name == DEMO_INSTALLER))
    demo = db.scalar(select(User).where(User.email == "installer@demo.suriajohor.my"))
    if demo is not None and sample is not None and demo.installer_id != sample.id:
        demo.installer_id = sample.id
        db.commit()


def main() -> None:
    from app.db import SessionLocal

    db = SessionLocal()
    try:
        n = add_real_installers(db)
        print(f"Added {n} real installer(s).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
