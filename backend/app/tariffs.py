"""Electricity tariff and solar-market assumptions used by the savings engine.

Every number here is an input the judges (or a SEDA officer) may question, so
each one carries its source. Update them in one place when TNB or SEDA change
the rules. Rates are Peninsular Malaysia base tariff, Regulatory Period 4
(1 Jul 2025 - 31 Dec 2027).
"""

AS_OF = "2026-11-27"

# sen -> RM
SEN = 0.01

TARIFFS = {
    "LV_GENERAL": {
        "label": "Low Voltage General (non-domestic)",
        "energy_rm_kwh": 27.03 * SEN,
        "capacity_rm_kwh": 8.83 * SEN,
        "network_rm_kwh": 14.82 * SEN,
        "retail_rm_month": 20.0,
        "md_rm_kw": 0.0,
        "tou": False,
        "source": "TNB RP4 tariff schedule (Jul 2025); cross-checked against an Aug 2026 TNB LV bill",
    },
    "LV_TOU": {
        "label": "Low Voltage Time-of-Use (non-domestic)",
        "energy_peak_rm_kwh": 28.52 * SEN,
        "energy_offpeak_rm_kwh": 24.43 * SEN,
        "capacity_rm_kwh": 8.83 * SEN,
        "network_rm_kwh": 14.82 * SEN,
        "retail_rm_month": 20.0,
        "md_rm_kw": 0.0,
        "tou": True,
        "source": "TNB RP4 ToU rates (Jul 2025); peak = weekdays 14:00-22:00",
    },
    "MV_GENERAL": {
        "label": "Medium Voltage General (non-domestic)",
        "energy_rm_kwh": 29.83 * SEN,
        "capacity_rm_kwh": 0.0,
        "network_rm_kwh": 0.0,
        "retail_rm_month": 200.0,
        "md_rm_kw": 29.43 + 59.84,  # capacity + network, charged on maximum demand
        "tou": False,
        "source": "Aug 2026 TNB MV bill (energy 29.83 sen/kWh; capacity RM29.43/kW + network RM59.84/kW)",
    },
}

# Automatic Fuel Adjustment - changes monthly. Aug 2026 MV bill showed RM0.038/kWh.
AFA_RM_KWH = 0.038
# Renewable Energy Fund (KWTBB) levy on the bill.
KWTBB_RATE = 0.016

# ToU peak window (weekdays), hour-of-day inclusive start, exclusive end.
PEAK_START_HOUR = 14
PEAK_END_HOUR = 22

# Solar ATAP (from 1 Jan 2026): exports by non-domestic users are credited at the
# monthly average System Marginal Price, same-month only, no carry-forward.
# Average SMP figure below is indicative and must be refreshed from ST data.
SMP_RM_KWH = 0.203

# Installed cost of rooftop solar (RM per kWp, turnkey). Indicative 2026 market
# ranges for C&I rooftop in Malaysia; installers replace these with real quotes.
CAPEX_TIERS_RM_PER_KWP = [
    (50, 3000.0),        # up to 50 kWp
    (200, 2600.0),       # 50-200 kWp
    (1000, 2300.0),      # 200-1,000 kWp
    (float("inf"), 2100.0),
]
OM_RATE = 0.01            # yearly O&M as share of capex
DEGRADATION = 0.005       # panel output loss per year
INVERTER_REPLACE_YEAR = 12
INVERTER_REPLACE_SHARE = 0.10
LIFETIME_YEARS = 25
DISCOUNT_RATE = 0.06

# Panel assumptions for roof capacity estimates.
PANEL_WATT = 550
PANEL_AREA_M2 = 2.6       # incl. spacing / walkways on flat or metal-deck roofs
USABLE_ROOF_SHARE = 0.65  # share of footprint usable after edges, skylights, plant

# Zero-upfront solar lease / PPA: typical offer is a discount on the solar part
# of the bill for 10-15 years. Indicative.
PPA_DISCOUNT = 0.15
PPA_TERM_YEARS = 15

# Green financing (e.g. via GTFS-participating banks). Indicative terms.
LOAN_RATE = 0.055
LOAN_YEARS = 5

# Grid emission factor, Peninsular Malaysia (tCO2/MWh). Indicative.
GRID_EF_KG_PER_KWH = 0.758

SOURCES = [
    {"item": "RP4 tariff structure and LV rates", "url": "https://www.mytnb.com.my/tariff/index.html"},
    {"item": "Solar ATAP guidelines (SEDA)", "url": "https://www.seda.gov.my/reportal/wp-content/uploads/2025/12/GUIDELINES-FOR-SOLAR-ACCELERATED.pdf"},
    {"item": "Solar yield (PVGIS v5.3, ERA5)", "url": "https://re.jrc.ec.europa.eu/pvg_tools/en/"},
]


def capex_per_kwp(kwp: float) -> float:
    for limit, rate in CAPEX_TIERS_RM_PER_KWP:
        if kwp <= limit:
            return rate
    return CAPEX_TIERS_RM_PER_KWP[-1][1]


def assumptions() -> dict:
    """All assumptions in one dict, shown on every report for transparency."""
    return {
        "as_of": AS_OF,
        "tariffs": {k: {kk: vv for kk, vv in v.items()} for k, v in TARIFFS.items()},
        "afa_rm_kwh": AFA_RM_KWH,
        "kwtbb_rate": KWTBB_RATE,
        "smp_rm_kwh": SMP_RM_KWH,
        "capex_tiers_rm_per_kwp": [[None if l == float("inf") else l, r] for l, r in CAPEX_TIERS_RM_PER_KWP],
        "om_rate": OM_RATE,
        "degradation": DEGRADATION,
        "lifetime_years": LIFETIME_YEARS,
        "discount_rate": DISCOUNT_RATE,
        "panel_watt": PANEL_WATT,
        "usable_roof_share": USABLE_ROOF_SHARE,
        "ppa_discount": PPA_DISCOUNT,
        "ppa_term_years": PPA_TERM_YEARS,
        "loan_rate": LOAN_RATE,
        "loan_years": LOAN_YEARS,
        "grid_ef_kg_per_kwh": GRID_EF_KG_PER_KWH,
        "sources": SOURCES,
    }
