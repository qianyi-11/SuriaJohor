"""Checks on the savings maths - the numbers judges will question first."""
import pytest

from app import tariffs as T
from app.services import savings

SENAI = [117.5, 119.5, 125.6, 110.8, 104.0, 94.1, 102.5, 110.9, 113.7, 116.5, 99.0, 102.0]


def test_solar_shape_sums_to_one():
    assert sum(savings.SOLAR_SHAPE) == pytest.approx(1.0)
    assert savings.SOLAR_SHAPE[3] == 0 and savings.SOLAR_SHAPE[22] == 0


def test_yearly_solar_matches_pvgis_yield():
    y1 = savings.first_year("LV_GENERAL", 100, SENAI, 50_000, "office_hours")
    assert y1["solar_kwh"] == pytest.approx(100 * sum(SENAI), rel=1e-6)
    assert y1["self_kwh"] + y1["export_kwh"] == pytest.approx(y1["solar_kwh"], rel=1e-6)


def test_small_system_is_fully_self_consumed_by_large_load():
    y1 = savings.first_year("LV_GENERAL", 20, SENAI, 200_000, "continuous")
    assert y1["self_consumption_ratio"] > 0.99
    # Every kWh then avoids the full LV rate plus KWTBB.
    expected = y1["solar_kwh"] * savings.avoided_rate_rm_kwh("LV_GENERAL")
    assert y1["saving_rm"] == pytest.approx(expected, rel=0.01)


def test_weekday_only_factory_exports_on_weekends():
    y1 = savings.first_year("LV_GENERAL", 200, SENAI, 30_000, "office_hours")
    assert y1["export_kwh"] > 0
    assert y1["self_consumption_ratio"] < 0.9


def test_bill_estimate_matches_real_lv_rate():
    # LV General = (27.03 + 8.83 + 14.82 sen) x 1.016 KWTBB, plus AFA and RM20 retail (no KWTBB on those).
    bill = savings.monthly_bill_rm("LV_GENERAL", 1000, None)
    assert bill == pytest.approx(1000 * 0.5068 * 1.016 + 1000 * T.AFA_RM_KWH + 20, rel=1e-6)


def test_mv_bill_matches_a_real_tnb_bill():
    # Real Aug 2026 MV bill: 6-31 Jul (26 days), 177,881 kWh, MD 395 kW, AFA RM0.0359/kWh,
    # total RM90,517.60. Fixed charges are prorated 26/31 by TNB.
    bill = savings.monthly_bill_rm("MV_GENERAL", 177_881, 395, afa_rm_kwh=0.0359, proration=26 / 31)
    assert bill == pytest.approx(90_517.60, rel=0.01)


def test_analyse_recommends_size_within_roof_and_positive_payback():
    r = savings.analyse("LV_GENERAL", 40_000, None, "two_shift", 300, SENAI)
    assert r["feasible"]
    assert 0 < r["recommended_kwp"] <= 300
    buy = r["options"]["purchase"]
    assert buy["payback_years"] is not None and 2 < buy["payback_years"] < 10
    assert r["options"]["lease"]["capex_rm"] == 0


def test_tiny_roof_is_not_feasible():
    r = savings.analyse("LV_GENERAL", 5_000, None, "office_hours", 2, SENAI)
    assert r["feasible"] is False


def test_unknown_tariff_rejected():
    with pytest.raises(ValueError):
        savings.analyse("XX", 1000, None, "office_hours", 50, SENAI)


def test_kwtbb_is_not_charged_on_afa_or_retail():
    # 10,000 kWh on LV General: KWTBB only on energy + capacity + network.
    t = T.TARIFFS["LV_GENERAL"]
    per_kwh = t["energy_rm_kwh"] + t["capacity_rm_kwh"] + t["network_rm_kwh"]
    expected = 10_000 * per_kwh * (1 + T.KWTBB_RATE) + 10_000 * T.AFA_RM_KWH + t["retail_rm_month"]
    assert savings.monthly_bill_rm("LV_GENERAL", 10_000, None) == pytest.approx(expected)


def test_mv_time_of_use_saves_more_at_peak_than_off_peak():
    assert savings.avoided_rate_rm_kwh("MV_TOU", peak=True) > savings.avoided_rate_rm_kwh("MV_TOU", peak=False)
    r = savings.analyse("MV_TOU", 100_000, 300, "two_shift", 1500, SENAI)
    assert r["feasible"] and r["options"]["purchase"]["payback_years"] is not None
