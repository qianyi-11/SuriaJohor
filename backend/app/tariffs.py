"""Electricity tariff and solar-market assumptions used by the savings engine.

Every number here is an input the judges (or a SEDA officer) may question, so
each one carries its source. Update them in one place when TNB or SEDA change
the rules. Rates are Peninsular Malaysia base tariff, Regulatory Period 4
(1 Jul 2025 - 31 Dec 2027).
"""

AS_OF = "2026-12-13"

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
    "MV_TOU": {
        "label": "Medium Voltage Time-of-Use (non-domestic)",
        "energy_peak_rm_kwh": 31.32 * SEN,
        "energy_offpeak_rm_kwh": 27.23 * SEN,
        "capacity_rm_kwh": 0.0,
        "network_rm_kwh": 0.0,
        "retail_rm_month": 200.0,
        # Charged only on the maximum demand recorded in peak hours (weekdays 14:00-22:00).
        "md_rm_kw": 30.19 + 66.87,
        "tou": True,
        "source": "TNB RP4 tariff page and bill calculator (rates from 1 Jul 2025); replaces old C2/E2/F2",
    },
}

# Automatic Fuel Adjustment - changes monthly (Dec 2026: +3.79 sen/kWh, TNB). TNB forecasts
# about 6-8 sen for Jan-Mar 2027. Applies to every non-domestic kWh.
AFA_RM_KWH = 0.0379
# Renewable Energy Fund (KWTBB) levy: 1.6% of the kWh and kW charges (energy, capacity,
# network, maximum demand). Not charged on AFA or the retail charge.
KWTBB_RATE = 0.016

# ToU peak window (weekdays), hour-of-day inclusive start, exclusive end.
# Weekends and 15 named public holidays are off-peak all day.
PEAK_START_HOUR = 14
PEAK_END_HOUR = 22

# Solar ATAP (from 1 Jan 2026): exports by non-domestic users are credited at the
# average System Marginal Price for 07:00-19:00 of the previous month, same month only,
# no carry-forward. Single Buyer publishes it by the 14th. Jan-Nov 2026 averaged RM0.2227/kWh
# (lowest 0.1881 in Mar, highest 0.2515 in Sep).
SMP_RM_KWH = 0.22

# Solar ATAP limits for businesses (Guidelines for Solar ATAP, paragraphs 4.1, 8.3-8.5, 12 and 14):
#   inverter output <= 100% of the average maximum demand over the last 12 months, never above 1,000 kW;
#   credited export per month <= kWac x 5 h x days, and <= the energy bought from TNB that month;
#   the arrangement ends after 10 years (then self-use only).
ATAP_MAX_KWAC = 1000.0
ATAP_TERM_YEARS = 10
ATAP_MAQ_HOURS = 5.0
ATAP_STUDY_KWAC = 72.0    # a Connection Assessment Study is needed above this size
# Panels (kWp) per kW of inverter. Typical design value; the installer confirms it.
DC_AC_RATIO = 1.2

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
# Panel types offered in the 3D designer: watt -> surface in m2 (typical sizes).
PANEL_TYPES_M2 = {550: 2.28 * 1.13, 610: 2.38 * 1.13, 650: 2.38 * 1.30}
PANEL_AREA_M2 = 2.6       # incl. spacing / walkways on flat or metal-deck roofs
USABLE_ROOF_SHARE = 0.65  # share of footprint usable after edges, skylights, plant

# Zero-upfront solar lease / PPA: typical offer is a discount on the solar part
# of the bill for 10-15 years. Indicative.
PPA_DISCOUNT = 0.15
PPA_TERM_YEARS = 15

# Bank financing. Indicative terms, not an offer.
LOAN_RATE = 0.055
LOAN_YEARS = 5
LOAN_TERMS = (5, 7, 10)

# Grid emission factor, Peninsular Malaysia 2024 (provisional), Energy Commission.
GRID_EF_KG_PER_KWH = 0.740

SOURCES = [
    {"item": "RP4 tariff rates (TNB)", "url": "https://www.mytnb.com.my/tariff/index.html"},
    {"item": "Average System Marginal Price (Single Buyer)", "url": "https://www.singlebuyer.com.my/market/market-data/system-marginal-price"},
    {"item": "Solar ATAP guidelines (SEDA)", "url": "https://www.seda.gov.my/reportal/wp-content/uploads/2025/12/GUIDELINES-FOR-SOLAR-ACCELERATED.pdf"},
    {"item": "Grid emission factor 2022-2024 (Energy Commission)", "url": "https://myenergystats.st.gov.my/documents/d/guest/grid-emission-factor-gef-in-malaysia-2022-2024-provisional-"},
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
        "inverter_replace_year": INVERTER_REPLACE_YEAR,
        "lifetime_years": LIFETIME_YEARS,
        "discount_rate": DISCOUNT_RATE,
        "panel_watt": PANEL_WATT,
        "usable_roof_share": USABLE_ROOF_SHARE,
        "ppa_discount": PPA_DISCOUNT,
        "ppa_term_years": PPA_TERM_YEARS,
        "loan_rate": LOAN_RATE,
        "loan_years": LOAN_YEARS,
        "atap_max_kwac": ATAP_MAX_KWAC,
        "atap_term_years": ATAP_TERM_YEARS,
        "dc_ac_ratio": DC_AC_RATIO,
        "grid_ef_kg_per_kwh": GRID_EF_KG_PER_KWH,
        "sources": SOURCES,
    }
