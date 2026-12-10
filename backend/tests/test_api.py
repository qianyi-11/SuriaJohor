"""API checks on a temporary in-memory database (never the real one)."""
import math

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.auth import create_token
from app.config import get_settings
from app.db import Base, get_db
from app.main import app
from app.models import Building, Installer, Park, QuoteRequest, Report, RoofAssessment, User
from app.routers import solar
from app.services.projects import upgrade_old_statuses
from app.services.roof import home_refs, looks_like_tank

SENAI = [117.5, 119.5, 125.6, 110.8, 104.0, 94.1, 102.5, 110.9, 113.7, 116.5, 99.0, 102.0]


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)
    with Session() as db:
        db.add(Building(id=1, source="osm", lat=1.63, lng=103.65, footprint_m2=3000))
        db.add(RoofAssessment(building_id=1, method="footprint_estimate", usable_area_m2=1950, max_panels=750,
                              max_kwp=412.5, yield_kwh_per_kwp=1316, max_annual_kwh=542850, score="high",
                              details={"monthly_kwh_per_kwp": SENAI}))
        db.commit()

    def override():
        with Session() as db:
            yield db
    app.dependency_overrides[get_db] = override
    yield TestClient(app)
    app.dependency_overrides.clear()


def bill(client):
    return client.post("/bills", json={"tariff_code": "MV_GENERAL", "monthly_kwh": 100000, "max_demand_kw": 300}).json()


def test_a_bill_cannot_be_used_by_guessing_its_number(client):
    b, other = bill(client), bill(client)
    body = {"building_id": 1, "bill_id": b["id"]}
    assert client.post("/reports", json=body).status_code == 404
    assert client.post("/reports", json={**body, "bill_token": other["access_token"]}).status_code == 404
    assert client.post("/reports", json={**body, "bill_token": b["access_token"]}).status_code == 200


def test_a_bill_token_is_not_a_login(client):
    headers = {"Authorization": f"Bearer {bill(client)['access_token']}"}
    assert client.get("/auth/me", headers=headers).status_code == 401


def test_redesign_makes_a_new_report_and_keeps_the_old_one(client):
    first = client.post("/reports", json={"building_id": 1, "monthly_kwh": 100000, "tariff_code": "MV_GENERAL",
                                          "max_demand_kw": 300}).json()
    second = client.post(f"/reports/{first['public_id']}/redesign", json={"panels": 200, "shade_loss": 0.05}).json()
    assert second["public_id"] != first["public_id"]
    assert second["recommended_kwp"] == 110
    assert second["results"]["shade_loss_pct"] == 5
    assert client.get(f"/reports/{first['public_id']}").json()["recommended_kwp"] == first["recommended_kwp"]


def test_design_bigger_than_the_roof_is_refused(client):
    r = client.post("/reports", json={"building_id": 1, "monthly_kwh": 50000, "layout": {"panels": 2000}})
    assert r.status_code == 422


def test_ai_bill_reading_stops_at_the_daily_cap(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "test")
    monkeypatch.setattr(get_settings(), "claude_daily_cap", 1)
    fields = {"tariff_code": "LV_GENERAL", "total_kwh": 1000, "billing_days": 30}
    monkeypatch.setattr(solar, "read_bill", lambda *_: (fields, "claude"))

    def send():
        return client.post("/bills/read", files={"file": ("b.png", b"x", "image/png")}).status_code
    assert [send(), send()] == [200, 429]


def test_only_photos_and_pdfs_are_accepted(client):
    assert client.post("/bills/read", files={"file": ("x.txt", b"hello", "text/plain")}).status_code == 422


def test_a_design_drawn_before_the_bill_is_brought_down_to_the_legal_limit(client):
    r = client.post("/reports", json={"building_id": 1, "tariff_code": "MV_GENERAL", "monthly_kwh": 30000, "max_demand_kw": 100,
                                      "layout": {"panels": 700}}).json()
    assert r["inputs"]["design_reduced_from"] == 700
    assert r["inputs"]["layout"]["panels"] == r["inputs"]["layout"]["target_panels"] == 218  # 120 kWp / 550 W
    assert r["results"]["inverter_kwac"] <= 100
    assert r["results"]["pathways"]["best_id"] != "self_use"


def test_bigger_panels_give_more_power_from_the_same_count(client):
    def kwp(watt):
        r = client.post("/reports", json={"building_id": 1, "tariff_code": "MV_GENERAL", "monthly_kwh": 100000, "max_demand_kw": 300,
                                          "layout": {"panels": 200, "panel_watt": watt}}).json()
        assert r["results"]["panels"] == 200
        return r["recommended_kwp"]
    assert (kwp(550), kwp(650)) == (110, 130)


def test_the_chosen_panel_grid_is_saved_exactly(client):
    grid = {"direction": "best", "portrait": True, "shift_u": 0.3712345678901234, "shift_v": 0.425}
    r = client.post("/reports", json={"building_id": 1, "tariff_code": "MV_GENERAL", "monthly_kwh": 100000, "max_demand_kw": 300,
                                      "layout": {"panels": 200, **grid}}).json()
    saved = client.get(f"/reports/{r['public_id']}").json()["inputs"]["layout"]
    assert {k: saved[k] for k in grid} == grid



def test_the_company_name_is_kept_when_the_design_changes(client):
    def make(company):
        return client.post("/reports", json={"building_id": 1, "monthly_kwh": 100000, "tariff_code": "MV_GENERAL", "max_demand_kw": 300,
                                             "company": company}).json()
    first = make("  Contoh Sdn Bhd ")
    assert first["inputs"]["company"] == "Contoh Sdn Bhd"
    assert client.post(f"/reports/{first['public_id']}/redesign", json={"panels": 200}).json()["inputs"]["company"] == "Contoh Sdn Bhd"
    assert make("   ")["inputs"]["company"] is None


def ring(corners, radius_m=20, lat=1.46, lng=103.98):
    k = radius_m / 111_000
    pts = [[lng + k * math.cos(2 * math.pi * i / corners), lat + k * math.sin(2 * math.pi * i / corners)] for i in range(corners)]
    return [*pts, pts[0]]


def test_round_outlines_are_tanks_and_factories_are_not():
    assert looks_like_tank(ring(14)) and looks_like_tank(ring(24))
    assert not looks_like_tank(ring(4)) and not looks_like_tank(ring(6)) and not looks_like_tank(None)
    stretched = [[103.98 + (x - 103.98) * 2, y] for x, y in ring(24)]
    assert not looks_like_tank(stretched)


def test_homes_and_tanks_are_left_out_of_the_totals_but_stay_in_the_3d_view(client):
    with next(app.dependency_overrides[get_db]()) as db:
        db.add(Park(id=1, slug="p", name="P", district="Kulai", lat=1.46, lng=103.98, bbox=[1, 103, 2, 104]))
        home = next(iter(home_refs()))
        for i, outline, ref in ((2, ring(4), "osm:way/1"), (3, ring(16), "osm:way/2"), (4, ring(4), home)):
            db.add(Building(id=i, park_id=1, source="osm", source_ref=ref, lat=1.46, lng=103.98, footprint=outline,
                            footprint_m2=1000))
            db.add(RoofAssessment(building_id=i, method="footprint_estimate", usable_area_m2=650, max_panels=250, max_kwp=100,
                                  yield_kwh_per_kwp=1300, max_annual_kwh=130000, score="medium", details={}))
        db.commit()
    assert client.get("/parks/p/summary").json()["roofs_assessed"] == 1
    d = client.get("/dashboard").json()
    assert d["steps"][0] == {"key": "roofs", "count": 2}  # this factory and the one every test has
    assert (d["parks"][0]["roofs"], d["parks"][0]["untapped_mwp"]) == (1, 0.1)
    assert d["parks"][0]["saving_rm_per_year"] > 0 and d["parks"][0]["lat"] == 1.46
    n = client.get("/buildings/2/neighbours").json()
    assert (n["park_roofs"], n["rank"], n["top_percent"], n["near_roofs"]) == (1, 1, 100, 0)
    marks = {f["id"]: f["properties"]["hidden"] for f in client.get("/parks/p/buildings.geojson").json()["features"]}
    assert marks == {2: False, 3: True, 4: True}
    assert client.post("/buildings/locate", json={"lat": 1.46, "lng": 103.98}).json()["id"] == 2


def test_hand_placed_panels_are_saved_with_the_design(client):
    first = client.post("/reports", json={"building_id": 1, "monthly_kwh": 100000, "tariff_code": "MV_GENERAL",
                                          "max_demand_kw": 300}).json()
    layout = {"panels": 3, "placed": ["0:1", "0:2", "4:7"]}
    r = client.post(f"/reports/{first['public_id']}/redesign", json=layout).json()
    assert r["inputs"]["layout"]["placed"] == layout["placed"]
    assert r["results"]["panels"] == 3
    assert client.post(f"/reports/{first['public_id']}/redesign", json={"panels": 1, "placed": ["x" * 40]}).status_code == 422


def test_search_finds_roofs_by_name_place_coordinates_and_google_link(client, monkeypatch):
    from app.services import search
    with next(app.dependency_overrides[get_db]()) as db:
        db.add(Park(id=1, slug="p", name="P", district="Kulai", lat=1.46, lng=103.98, bbox=[1.4, 103.9, 1.5, 104.0]))
        db.add(Building(id=2, park_id=1, source="osm", source_ref="osm:way/9", name="Acme Plastics Sdn Bhd",
                        lat=1.46, lng=103.98, footprint=ring(4), footprint_m2=1000))
        db.commit()
    monkeypatch.setattr(search, "places", lambda q: [("Jalan Acme, Pasir Gudang", 1.46, 103.98), ("Far away", 1.9, 103.3)])
    monkeypatch.setattr(search, "expand", lambda url: "https://www.google.com/maps/place/Acme/@1.5,103.9,17z/data=!3d1.46!4d103.98")

    def find(q):
        return [(h["kind"], h["building_id"], h["park_slug"]) for h in client.get("/search", params={"q": q}).json()]
    assert find("acme") == [("roof", 2, "p"), ("place", 2, "p"), ("place", None, None)]
    assert find("1.46, 103.98") == [("point", 2, "p")]
    assert find("https://www.google.com/maps/place/Acme/@1.5,103.9,17z/data=!4m6!3d1.46!4d103.98") == [("point", 2, "p")]
    assert find("https://maps.app.goo.gl/abc123") == [("point", 2, "p")]
    assert find("https://example.com/no-place") == []
    assert find("100%") == [("place", 2, "p"), ("place", None, None)]  # % is a letter here, not a wildcard


def test_google_maps_links_and_coordinates_are_read():
    from app.services.search import is_short_link, point_in
    assert point_in("1.60291, 103.67523") == (1.60291, 103.67523)
    assert point_in("https://www.google.com/maps/@1.6,103.6,17z") == (1.6, 103.6)
    # The place pin wins over the map centre, and the last pin is the place.
    assert point_in("https://www.google.com/maps/place/X/@1.5,103.5,17z/data=!3d1.1!4d1.1!3d1.6029!4d103.6752") == (1.6029, 103.6752)
    assert point_in("3.139, 101.686") is None  # Kuala Lumpur is outside Johor
    assert is_short_link("https://maps.app.goo.gl/x") and not is_short_link("https://evil.example/maps.app.goo.gl")


def test_neighbours_rank_the_roof_and_count_roofs_within_1_km(client):
    with next(app.dependency_overrides[get_db]()) as db:
        db.add(Park(id=7, slug="q", name="Q", district="Kulai", lat=1.5, lng=103.7, bbox=[1, 103, 2, 104]))
        # (id, lat, lng, kWp, already has solar): 11 is the roof we look at; 14 is ~3 km away.
        for i, lat, lng, kwp, solar in ((11, 1.5, 103.7, 200, None), (12, 1.503, 103.7, 400, None),
                                        (13, 1.5, 103.705, 100, True), (14, 1.527, 103.7, 50, None)):
            db.add(Building(id=i, park_id=7, source="osm", source_ref=f"osm:way/{i}", lat=lat, lng=lng,
                            footprint=ring(4, lat=lat, lng=lng), footprint_m2=2000, existing_solar=solar))
            db.add(RoofAssessment(building_id=i, method="footprint_estimate", usable_area_m2=1300, max_panels=400,
                                  max_kwp=kwp, yield_kwh_per_kwp=1300, max_annual_kwh=kwp * 1300, score="high",
                                  details={}))
        db.commit()
    n = client.get("/buildings/11/neighbours").json()
    assert (n["park_roofs"], n["rank"], n["top_percent"]) == (4, 2, 50)
    assert (n["near_roofs"], n["near_with_solar"], n["near_untapped_mwp"]) == (2, 1, 0.4)
    assert n["near_saving_rm_per_year"] > 0


def test_track_my_project_from_quote_request_to_switch_on(client):
    with next(app.dependency_overrides[get_db]()) as db:
        db.add(Installer(id=1, name="Sun Co", district="Johor Bahru", rating=4.5, max_kwp=5000))
        db.add(Installer(id=2, name="Other Co", district="Johor Bahru"))
        db.add(User(id=1, email="i@x.my", name="I", role="installer", password_hash="x", installer_id=1))
        db.add(User(id=2, email="o@x.my", name="O", role="installer", password_hash="x", installer_id=2))
        db.commit()
        me, other = ({"Authorization": f"Bearer {create_token(db.get(User, i))}"} for i in (1, 2))
    rep = client.post("/reports", json={"building_id": 1, "monthly_kwh": 100000, "tariff_code": "MV_GENERAL",
                                        "max_demand_kw": 300}).json()["public_id"]
    q = client.post("/quotes", json={"report_public_id": rep, "installer_id": 1, "contact_name": "Ali",
                                     "contact_phone": "0123456789"}).json()
    assert q["status"] == "requested" and [u["stage"] for u in q["updates"]] == ["requested"]

    # Only the installer the SME picked can move the project on.
    assert client.patch(f"/quotes/{q['id']}", json={"status": "site_survey"}, headers=other).status_code == 404
    assert client.patch(f"/quotes/{q['id']}", json={"status": "won"}, headers=me).status_code == 422
    client.patch(f"/quotes/{q['id']}", json={"status": "site_survey", "note": "Visit on Monday"}, headers=me)
    client.patch(f"/quotes/{q['id']}", json={"status": "site_survey"}, headers=me)  # no change, no new entry
    client.patch(f"/quotes/{q['id']}", json={"status": "signed"}, headers=me)

    # The SME sees the steps on their report, without anyone's phone number.
    (p,) = client.get(f"/reports/{rep}/projects").json()
    assert (p["installer_name"], p["status"]) == ("Sun Co", "signed")
    assert [(u["stage"], u["note"]) for u in p["updates"]] == [
        ("requested", None), ("site_survey", "Visit on Monday"), ("signed", None)]
    assert "contact_phone" not in p
    assert client.get("/installer/leads", headers=me).json()[0]["updates"][-1]["stage"] == "signed"

    d = client.get("/dashboard").json()
    assert [s["key"] for s in d["steps"]] == ["roofs", "reports", "quote_requests", "signed", "switched_on"]
    assert [s["count"] for s in d["steps"][2:]] == [1, 1, 0]
    assert {s["key"]: s["count"] for s in d["projects_at"]}["signed"] == 1 and d["signed_mwp"] > 0


def test_old_statuses_are_upgraded_to_project_steps_once(client):
    with next(app.dependency_overrides[get_db]()) as db:
        db.add(Installer(id=1, name="Sun Co", district="Johor Bahru"))
        rep = client.post("/reports", json={"building_id": 1, "monthly_kwh": 100000, "tariff_code": "MV_GENERAL",
                                            "max_demand_kw": 300}).json()
        report_id = db.scalar(select(Report.id).where(Report.public_id == rep["public_id"]))
        for i, old in enumerate(["new", "contacted", "quoted", "won", "lost"], start=1):
            db.add(QuoteRequest(id=i, report_id=report_id, installer_id=1, contact_name="A", contact_phone="0123456",
                                status=old))
        db.commit()
        assert upgrade_old_statuses(db) == 10
        assert upgrade_old_statuses(db) == 0
        got = {q.id: (q.status, [u.stage for u in q.updates]) for q in db.scalars(select(QuoteRequest))}
    assert got == {1: ("requested", ["requested"]), 2: ("requested", ["requested"]),
                   3: ("proposal", ["requested", "proposal"]), 4: ("signed", ["requested", "signed"]),
                   5: ("closed", ["requested", "closed"])}
