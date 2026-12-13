"""Official limits and the option comparison, checked against the Solar ATAP guideline."""
import pytest

from app import tariffs as T
from app.services import pathways, policy, savings

SENAI = [117.5, 119.5, 125.6, 110.8, 104.0, 94.1, 102.5, 110.9, 113.7, 116.5, 99.0, 102.0]


def run(kwh=100_000, md=300.0, tariff="MV_GENERAL", profile="office_hours", roof=2000, site=None, **kw):
    r = savings.analyse(tariff, kwh, md, profile, roof, SENAI, **kw)
    return r, pathways.compare(tariff, kwh, profile, SENAI, r, site or {}, kw.get("shade_loss", 0.0))


def option(c, id_):
    return next(o for o in c["options"] if o["id"] == id_)


def status(o, check):
    return next((c["status"] for c in o["checks"] if c["id"] == check), None)


def test_inverter_never_exceeds_maximum_demand():
    r, _ = run(kwh=177_881, md=395, profile="two_shift", roof=1630)
    assert r["inverter_kwac"] <= 395
    assert r["limited_by"] == "atap"


def test_inverter_never_exceeds_1000_kw():
    r, _ = run(kwh=2_000_000, md=5000, profile="continuous", roof=10_000)
    assert r["atap_limit"]["max_kwac"] == 1000
    assert r["inverter_kwac"] <= 1000


def test_missing_maximum_demand_is_estimated_and_flagged():
    r, c = run(md=None, tariff="LV_GENERAL")
    assert r["atap_limit"]["max_demand_source"] == "estimated"
    assert status(option(c, "buy"), "size") == "todo"


def test_export_credit_is_capped_and_ends_after_ten_years():
    y = savings.first_year("LV_GENERAL", 400, SENAI, 5_000, "office_hours")
    assert 0 < y["saving_credit_rm"] < y["export_kwh"] * T.SMP_RM_KWH  # more export than can be credited
    only_self = y["saving_self_rm"] * (1 - T.DEGRADATION) ** 10
    assert savings.saving_in_year(y, 11) == pytest.approx(only_self)
    assert savings.saving_in_year(y, 10) > only_self + 0.9 * y["saving_credit_rm"]
    no_export = savings.first_year("LV_GENERAL", 400, SENAI, 5_000, "office_hours", export=False)
    assert no_export["saving_credit_rm"] == 0


def test_shade_lowers_solar():
    a, b = (savings.first_year("LV_GENERAL", 100, SENAI, 50_000, "office_hours", s)["solar_kwh"] for s in (0, 0.1))
    assert b == pytest.approx(a * 0.9)


def test_longer_loans_are_easier_each_month():
    r, _ = run()
    net = [t["monthly_net_rm"] for t in r["loan_terms"]["terms"]]
    assert net == sorted(net)


def test_small_budget_is_not_told_to_pay_cash():
    _, c = run(site={"ownership": "owner", "cash_budget_rm": 50_000})
    assert option(c, "buy")["state"] == "stop"
    assert c["best_id"] in ("loan", "lease")


def test_no_upfront_goal_never_picks_a_cash_option():
    _, c = run(site={"ownership": "owner", "cash_budget_rm": 9_000_000, "goal": "no_upfront"})
    assert option(c, c["best_id"])["upfront_rm"] == 0


def test_landlord_refusal_stops_every_roof_option():
    _, c = run(site={"ownership": "tenant", "landlord_agrees": "no"})
    assert c["best_id"] == "green_tariff"
    assert all(o["state"] == "stop" for o in c["options"] if o["id"] != "green_tariff")


def test_short_lease_is_flagged():
    _, c = run(site={"ownership": "tenant", "landlord_agrees": "yes", "lease_years_left": 4})
    assert status(option(c, "lease"), "lease") == "todo"


def test_multi_tenant_cannot_use_atap():
    _, c = run(site={"ownership": "owner", "multi_tenant": True})
    assert {o["id"] for o in c["options"] if o["state"] == "stop"} >= {"buy", "loan", "lease"}


def test_oversized_design_is_stopped_not_hidden():
    r, c = run(md=100, design_kwp=500)
    assert r["recommended_kwp"] == 500
    assert status(option(c, "buy"), "size") == "stop"


def test_old_reports_learn_about_policy_changes(monkeypatch):
    used = policy.versions()
    assert policy.updates_since(used) == []
    monkeypatch.setitem(policy.BY_ID["get"], "version", used["get"] + 1)
    assert [u["id"] for u in policy.updates_since(used)] == ["get"]


def test_tenant_gains_stop_when_the_lease_ends():
    owner = run(site={"ownership": "owner"})[1]
    tenant = run(site={"ownership": "tenant", "landlord_agrees": "yes", "lease_years_left": 12})[1]
    for id_ in ("buy", "loan", "lease", "self_use"):
        assert option(tenant, id_)["counted_years"] == 12
        assert option(tenant, id_)["lifetime_rm"] < option(owner, id_)["lifetime_rm"]


def test_short_lease_does_not_recommend_paying_for_a_system():
    _, c = run(site={"ownership": "tenant", "landlord_agrees": "yes", "lease_years_left": 3, "cash_budget_rm": 9_000_000})
    assert option(c, "buy")["state"] == "stop"
    assert option(c, "loan")["state"] == "stop"
    assert c["best_id"] == "lease"


def test_money_back_chart_matches_each_option():
    owner = run(site={"ownership": "owner"})[1]
    tenant = run(site={"ownership": "tenant", "landlord_agrees": "yes", "lease_years_left": 12})[1]
    for id_ in ("buy", "loan", "lease"):
        o = option(owner, id_)
        assert len(o["cashflow_rm"]) == 26  # today plus 25 years
        # The chart's last point is the lifetime figure shown on the option card (lease counts its 20-year term).
        assert abs(sum(o["cashflow_rm"]) - o["lifetime_rm"]) <= 26
        t = option(tenant, id_)
        assert len(t["cashflow_rm"]) == 13  # a tenant's line stops when the lease ends
        assert abs(sum(t["cashflow_rm"]) - t["lifetime_rm"]) <= 13
    assert option(owner, "buy")["cashflow_rm"][0] < 0  # cash is paid on day one


def test_owners_see_the_gita_tax_deadline_and_lessees_do_not():
    _, c = run()
    assert status(option(c, "buy"), "gita") == "ok"
    assert status(option(c, "loan"), "gita") == "ok"
    assert status(option(c, "lease"), "gita") is None
    assert "31 Dec 2026" in next(x["text"] for x in option(c, "buy")["checks"] if x["id"] == "gita")


def test_supabase_address_uses_installed_driver():
    from app.db import normalize_url
    assert normalize_url("postgresql://u:p@h:5432/postgres") == "postgresql+psycopg://u:p@h:5432/postgres"
    assert normalize_url("postgres://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_url("postgresql+psycopg://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_url("sqlite:///./suriajohor.db") == "sqlite:///./suriajohor.db"


def test_solar_data_still_works_when_the_disk_is_read_only(monkeypatch):
    """Vercel's disk is read-only, so the PVGIS cache file can't be saved there."""
    import pathlib

    from app.services import pvgis

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"outputs": {"monthly": {"fixed": [{"E_m": 100.0}] * 12}, "totals": {"fixed": {"E_y": 1200.0}}},
                    "inputs": {"meteo_data": {"radiation_db": "TEST"}}}

    def read_only(*_a, **_k):
        raise OSError("read-only file system")
    monkeypatch.setattr(pvgis, "CACHE_FILE", pathlib.Path("no-such-dir/pvgis_cache.json"))
    monkeypatch.setattr(pathlib.Path, "mkdir", read_only)
    monkeypatch.setattr(pvgis.httpx, "get", lambda *a, **k: Reply())
    first = pvgis.monthly_yield(5.0, 100.0)
    assert first["annual_kwh_per_kwp"] == 1200.0
    monkeypatch.setattr(pvgis.httpx, "get", read_only)  # second time comes from memory, not the network
    assert pvgis.monthly_yield(5.0, 100.0) == first
