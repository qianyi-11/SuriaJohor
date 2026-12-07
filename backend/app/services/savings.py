"""Solar savings engine - plain, checkable maths (no AI).

Simulates a typical weekday and weekend day for each month:
  solar output (PVGIS monthly yield, spread over daylight hours)
  vs. the business's load (monthly kWh spread by its operating pattern).
Solar used on site avoids the full per-kWh tariff; surplus is exported and
credited at the average SMP under Solar ATAP (same month only).
"""
from __future__ import annotations

import math
from dataclasses import dataclass

from .. import tariffs as T

DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
MIN_SELF_USE = 0.70  # recommended systems use at least 70% of their solar on site
WEEKDAY_SHARE = 5 / 7

# Daylight curve for Johor (~1.5 N): sunrise ~07:00, sunset ~19:15 all year.
_SOLAR_SHAPE = [0.0] * 24
for _h in range(7, 19):
    _SOLAR_SHAPE[_h] = math.sin(math.pi * ((_h + 0.5) - 7) / 12)
_s = sum(_SOLAR_SHAPE)
SOLAR_SHAPE = [v / _s for v in _SOLAR_SHAPE]

# Relative hourly load weights for common SME operating patterns.
PROFILES = {
    "office_hours": {  # 1 shift, Mon-Fri 08:00-18:00
        "label": "1 shift (Mon-Fri, 8am-6pm)",
        "weekday": [0.15] * 8 + [1.0] * 10 + [0.15] * 6,
        "weekend": [0.15] * 24,
    },
    "two_shift": {  # Mon-Sat 07:00-23:00
        "label": "2 shifts (Mon-Sat, 7am-11pm)",
        "weekday": [0.2] * 7 + [1.0] * 16 + [0.2],
        "weekend": [0.2] * 7 + [0.6] * 16 + [0.2],
    },
    "continuous": {  # 24/7 process load with a mild daytime bump
        "label": "24/7 operation",
        "weekday": [0.9] * 7 + [1.1] * 12 + [0.9] * 5,
        "weekend": [0.85] * 24,
    },
}


@dataclass
class MonthFlow:
    solar_kwh: float
    self_kwh: float
    export_kwh: float
    self_peak_kwh: float  # self-consumed during ToU peak window


def _month_flow(month: int, kwp: float, yield_month_kwh_per_kwp: float, load_month_kwh: float,
                profile: str) -> MonthFlow:
    days = DAYS_IN_MONTH[month]
    p = PROFILES[profile]
    wd_days = days * WEEKDAY_SHARE
    we_days = days - wd_days
    # Scale load weights so the month's total load matches the bill.
    weight_total = sum(p["weekday"]) * wd_days + sum(p["weekend"]) * we_days
    k = load_month_kwh / weight_total if weight_total else 0.0
    solar_day = kwp * yield_month_kwh_per_kwp / days

    solar = self_ = export = self_peak = 0.0
    for day_type, n_days in (("weekday", wd_days), ("weekend", we_days)):
        for h in range(24):
            s = solar_day * SOLAR_SHAPE[h]
            load = k * p[day_type][h]
            used = min(s, load)
            solar += s * n_days
            self_ += used * n_days
            export += (s - used) * n_days
            if day_type == "weekday" and T.PEAK_START_HOUR <= h < T.PEAK_END_HOUR:
                self_peak += used * n_days
    return MonthFlow(solar, self_, export, self_peak)


def avoided_rate_rm_kwh(tariff_code: str, peak: bool | None = None) -> float:
    """Value of 1 kWh of solar used on site (before KWTBB)."""
    t = T.TARIFFS[tariff_code]
    if t["tou"]:
        energy = t["energy_peak_rm_kwh"] if peak else t["energy_offpeak_rm_kwh"]
    else:
        energy = t["energy_rm_kwh"]
    return energy + t["capacity_rm_kwh"] + t["network_rm_kwh"] + T.AFA_RM_KWH


def monthly_bill_rm(tariff_code: str, kwh: float, md_kw: float | None, peak_share: float = 0.5,
                    afa_rm_kwh: float | None = None, proration: float = 1.0) -> float:
    """Approximate TNB bill (used to sanity-check an uploaded bill).

    `proration` scales the fixed monthly charges (maximum demand, retail) for a
    part-month billing period, e.g. 26/31 - TNB prorates these by days.
    """
    t = T.TARIFFS[tariff_code]
    afa = T.AFA_RM_KWH if afa_rm_kwh is None else afa_rm_kwh
    if t["tou"]:
        energy = kwh * (peak_share * t["energy_peak_rm_kwh"] + (1 - peak_share) * t["energy_offpeak_rm_kwh"])
    else:
        energy = kwh * t["energy_rm_kwh"]
    variable = energy + kwh * (t["capacity_rm_kwh"] + t["network_rm_kwh"] + afa)
    fixed = ((md_kw or 0.0) * t["md_rm_kw"] + t["retail_rm_month"]) * proration
    return (variable + fixed) * (1 + T.KWTBB_RATE)


def first_year(tariff_code: str, kwp: float, monthly_yield: list[float], monthly_kwh: float,
               profile: str) -> dict:
    """Year-1 energy flows and RM savings for a system of `kwp`."""
    t = T.TARIFFS[tariff_code]
    solar = self_ = export = saving = 0.0
    months = []
    for m in range(12):
        f = _month_flow(m, kwp, monthly_yield[m], monthly_kwh, profile)
        if t["tou"]:
            sav_self = (f.self_peak_kwh * avoided_rate_rm_kwh(tariff_code, peak=True)
                        + (f.self_kwh - f.self_peak_kwh) * avoided_rate_rm_kwh(tariff_code, peak=False))
        else:
            sav_self = f.self_kwh * avoided_rate_rm_kwh(tariff_code)
        # Export credit offsets only this month's remaining energy charge (no carry-forward).
        remaining_kwh = max(monthly_kwh - f.self_kwh, 0.0)
        energy_rate = t.get("energy_rm_kwh") or t.get("energy_offpeak_rm_kwh")
        credit = min(f.export_kwh * T.SMP_RM_KWH, remaining_kwh * energy_rate)
        month_saving = (sav_self + credit) * (1 + T.KWTBB_RATE)
        solar += f.solar_kwh
        self_ += f.self_kwh
        export += f.export_kwh
        saving += month_saving
        months.append({"month": m + 1, "solar_kwh": round(f.solar_kwh), "self_kwh": round(f.self_kwh),
                       "export_kwh": round(f.export_kwh), "saving_rm": round(month_saving, 2)})
    return {
        "solar_kwh": solar,
        "self_kwh": self_,
        "export_kwh": export,
        "saving_rm": saving,
        "self_consumption_ratio": self_ / solar if solar else 0.0,
        "solar_fraction": self_ / (monthly_kwh * 12) if monthly_kwh else 0.0,
        "months": months,
    }


def _irr(cashflows: list[float]) -> float | None:
    lo, hi = -0.99, 1.0

    def npv(r: float) -> float:
        return sum(cf / (1 + r) ** i for i, cf in enumerate(cashflows))

    if npv(lo) * npv(hi) > 0:
        return None
    for _ in range(200):
        mid = (lo + hi) / 2
        if npv(lo) * npv(mid) <= 0:
            hi = mid
        else:
            lo = mid
    return (lo + hi) / 2


def purchase_case(kwp: float, year1_saving: float) -> dict:
    capex = kwp * T.capex_per_kwp(kwp)
    flows = [-capex]
    cumulative = -capex
    payback = None
    for y in range(1, T.LIFETIME_YEARS + 1):
        saving = year1_saving * (1 - T.DEGRADATION) ** (y - 1)
        cost = capex * T.OM_RATE + (capex * T.INVERTER_REPLACE_SHARE if y == T.INVERTER_REPLACE_YEAR else 0.0)
        net = saving - cost
        flows.append(net)
        prev = cumulative
        cumulative += net
        if payback is None and cumulative >= 0:
            payback = (y - 1) + (-prev / net if net else 0)
    npv = sum(cf / (1 + T.DISCOUNT_RATE) ** i for i, cf in enumerate(flows))
    irr = _irr(flows)
    return {
        "capex_rm": round(capex),
        "payback_years": round(payback, 1) if payback is not None else None,
        "irr_pct": round(irr * 100, 1) if irr is not None else None,
        "npv_rm": round(npv),
        "lifetime_net_saving_rm": round(sum(flows)),
    }


def lease_case(year1_saving: float) -> dict:
    """Zero-upfront lease/PPA: the business keeps a discount share of the solar value."""
    yearly = year1_saving * T.PPA_DISCOUNT
    return {
        "capex_rm": 0,
        "yearly_saving_rm": round(yearly),
        "term_years": T.PPA_TERM_YEARS,
        "term_saving_rm": round(sum(yearly * (1 - T.DEGRADATION) ** y for y in range(T.PPA_TERM_YEARS))),
    }


def loan_case(kwp: float, year1_saving: float) -> dict:
    capex = kwp * T.capex_per_kwp(kwp)
    r = T.LOAN_RATE / 12
    n = T.LOAN_YEARS * 12
    instalment = capex * r / (1 - (1 + r) ** -n)
    monthly_saving = year1_saving / 12
    return {
        "capex_rm": round(capex),
        "monthly_instalment_rm": round(instalment),
        "monthly_saving_rm": round(monthly_saving),
        "monthly_net_rm": round(monthly_saving - instalment - capex * T.OM_RATE / 12),
        "loan_years": T.LOAN_YEARS,
        "loan_rate_pct": T.LOAN_RATE * 100,
    }


def size_options(max_kwp: float) -> list[float]:
    """Candidate system sizes up to the roof limit."""
    if max_kwp <= 0:
        return []
    steps = 24
    sizes = sorted({round(max_kwp * i / steps, 1) for i in range(1, steps + 1)})
    return [s for s in sizes if s >= 3]


def analyse(tariff_code: str, monthly_kwh: float, md_kw: float | None, profile: str,
            max_kwp: float, monthly_yield: list[float]) -> dict:
    """Full report: recommended size + purchase / lease / loan comparison."""
    if tariff_code not in T.TARIFFS:
        raise ValueError(f"Unknown tariff {tariff_code}")
    if profile not in PROFILES:
        raise ValueError(f"Unknown operating profile {profile}")

    # Size for self-use (what Solar ATAP is designed for): pick the best NPV among
    # sizes where at least MIN_SELF_USE of the solar is used on site.
    best = fallback = None
    curve = []
    for kwp in size_options(max_kwp):
        y1 = first_year(tariff_code, kwp, monthly_yield, monthly_kwh, profile)
        buy = purchase_case(kwp, y1["saving_rm"])
        curve.append({"kwp": kwp, "npv_rm": buy["npv_rm"], "payback_years": buy["payback_years"],
                      "self_consumption_ratio": round(y1["self_consumption_ratio"], 3)})
        if fallback is None:
            fallback = (kwp, y1, buy)
        if y1["self_consumption_ratio"] >= MIN_SELF_USE and (best is None or buy["npv_rm"] > best[2]["npv_rm"]):
            best = (kwp, y1, buy)
    best = best or fallback

    current_bill = monthly_bill_rm(tariff_code, monthly_kwh, md_kw)
    if best is None:
        return {"feasible": False, "reason": "Roof too small for a commercial system (< 3 kWp).",
                "current_monthly_bill_rm": round(current_bill, 2)}

    kwp, y1, buy = best
    return {
        "feasible": True,
        "recommended_kwp": kwp,
        "panels": math.ceil(kwp * 1000 / T.PANEL_WATT),
        "roof_max_kwp": round(max_kwp, 1),
        "current_monthly_bill_rm": round(current_bill, 2),
        "year1": {
            "solar_kwh": round(y1["solar_kwh"]),
            "self_kwh": round(y1["self_kwh"]),
            "export_kwh": round(y1["export_kwh"]),
            "saving_rm": round(y1["saving_rm"]),
            "monthly_saving_rm": round(y1["saving_rm"] / 12),
            "bill_reduction_pct": round(100 * (y1["saving_rm"] / 12) / current_bill, 1) if current_bill else None,
            "self_consumption_pct": round(100 * y1["self_consumption_ratio"], 1),
            "solar_fraction_pct": round(100 * y1["solar_fraction"], 1),
            "months": y1["months"],
        },
        "co2_tonnes_per_year": round(y1["solar_kwh"] * T.GRID_EF_KG_PER_KWH / 1000, 1),
        "options": {
            "purchase": buy,
            "lease": lease_case(y1["saving_rm"]),
            "loan": loan_case(kwp, y1["saving_rm"]),
        },
        "size_curve": curve,
        "profile_label": PROFILES[profile]["label"],
        "tariff_label": T.TARIFFS[tariff_code]["label"],
    }
