"""API checks on a temporary in-memory database (never the real one)."""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import get_settings
from app.db import Base, get_db
from app.main import app
from app.models import Building, RoofAssessment
from app.routers import solar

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
