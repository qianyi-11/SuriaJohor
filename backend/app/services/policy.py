"""Dated register of the energy policies SuriaJohor relies on.

"Policies keep updating" is one of the three blockers in the problem statement, so
each rule has a version and the day it was last checked. A report remembers the
versions it used; when one changes here, old reports say so instead of going stale.

To update a policy: change the facts, raise `version`, set `checked_on`, and add a
line to `changes`. `confidence` is "official" when we read the issuing authority's
own document, "reported" when it comes from news, and "confirm" when the current
terms could not be confirmed.
"""
from __future__ import annotations

GET_PREMIUM_RM_KWH = {1: 0.05, 2: 0.04, 3: 0.03}
GET_BLOCK_KWH = 1000

POLICIES = [
    {
        "id": "atap", "version": 1, "name": "Solar ATAP", "authority": "Energy Commission / SEDA",
        "effective_from": "2026-01-01", "checked_on": "2026-12-13", "confidence": "official",
        "summary": "Put solar on your own roof, use it first, and get bill credit for the surplus.",
        "key_rules": [
            "Inverter size up to 100% of your average maximum demand, and never above 1,000 kW.",
            "Surplus is credited at the average market price (SMP) for 7am-7pm of the previous month, in the same month only.",
            "The credit only reduces the energy charge. It does not reduce the fuel adjustment (AFA) or other charges, and is never paid out as cash.",
            "The credit arrangement lasts up to 10 years. After that the system is for your own use.",
            "You must use a SEDA registered installer (RPVSP). The application fee is RM7.50 per kW.",
            "Above 72 kW, TNB needs a Connection Assessment Study, paid by the applicant (up to RM1,000, RM5,000 or RM8,000 by size).",
            "The system must be switched on within 18 months of approval.",
            "Multi-tenant consumers and consumers who also generate power (such as co-generation) cannot apply.",
        ],
        "source_url": "https://www.seda.gov.my/reportal/wp-content/uploads/2025/12/GUIDELINES-FOR-SOLAR-ACCELERATED.pdf",
        "changes": [{"date": "2026-01-01", "text": "Solar ATAP started."}],
    },
    {
        "id": "gita", "version": 1, "name": "Green tax allowance (GITA)", "authority": "MGTC / Ministry of Finance",
        "effective_from": "2024-01-01", "checked_on": "2026-12-13", "confidence": "official",
        "summary": "A company that buys solar can claim part of the cost against its tax.",
        "key_rules": [
            "Solar paid for by 31 Dec 2026: claim 60% of the cost, against up to 70% of the year's taxable income.",
            "From 1 Jan 2027 (Budget 2027 proposal): only solar with a battery qualifies, at 100%. Solar on its own no longer qualifies.",
            "Only the owner can claim. A business on a zero-upfront lease or PPA cannot.",
            "The equipment must be listed in the MyHIJAU directory. Apply to MGTC within 24 months, then claim from LHDN.",
        ],
        "source_url": "https://belanjawan.mof.gov.my/pdf/belanjawan2027/ucapan/tax-measures.pdf",
        "changes": [{"date": "2026-10-09", "text": "Budget 2027 proposes that solar on its own loses GITA from 2027."}],
    },
    {
        "id": "selco", "version": 2, "name": "Self-consumption solar (SELCO)", "authority": "Energy Commission",
        "effective_from": "2026-07-24", "checked_on": "2026-12-13", "confidence": "official",
        "summary": "Solar for your own use only. Nothing is sold to the grid.",
        "key_rules": [
            "No export to the grid, so surplus solar is not paid for.",
            "No size limit for businesses, subject to TNB's technical rules.",
            "Above 72 kW, your own consultant does the grid connection study.",
            "At 1 MW and above: a battery of at least 1 hour is needed, and extra government charges apply.",
            "Cannot be combined with Solar ATAP on the same premises.",
        ],
        "source_url": "https://www.st.gov.my/sites/default/files/2026-07/Guidelines-for-Solar-Photovoltaic-for-Self-Consumption-In-Peninsular-Malaysia.pdf",
        "changes": [{"date": "2026-07-24", "text": "Revised guideline: no size limit for businesses; a battery is needed at 1 MW and above."}],
    },
    {
        "id": "get", "version": 1, "name": "Green Electricity Tariff (GET)", "authority": "TNB",
        "effective_from": "2025-07-01", "checked_on": "2026-12-13", "confidence": "official",
        "summary": "Buy green electricity through your TNB bill. Nothing is installed.",
        "key_rules": [
            "Extra charge of 5, 4 or 3 sen per kWh for a 1, 2 or 3-year subscription.",
            "Businesses subscribe in blocks of 1,000 kWh, up to 130% of average use.",
            "Green units are exempt from the fuel adjustment (AFA) and the 1.6% RE Fund charge.",
            "Subscribers receive renewable energy certificates each year, useful for customers who ask for ESG proof.",
            "Places are limited and given first come, first served. Leaving early costs 2 sen per remaining kWh.",
        ],
        "source_url": "https://www.tnb.com.my/get",
        "changes": [{"date": "2025-07-01", "text": "The extra charge was cut to 3-5 sen per kWh."}],
    },
    {
        "id": "tariff", "version": 1, "name": "TNB business tariff (RP4)", "authority": "Energy Commission / TNB",
        "effective_from": "2025-07-01", "checked_on": "2026-12-13", "confidence": "official",
        "summary": "The electricity prices used to work out your saving.",
        "key_rules": [
            "Low-voltage users pay for energy, capacity and network by the kWh, so solar saves all three.",
            "Medium-voltage users pay capacity and network on maximum demand, which solar may not reduce.",
            "On Time-of-Use, peak is weekdays 2pm-10pm. Weekends and public holidays are off-peak.",
            "The fuel adjustment (AFA) changes every month. It was +3.79 sen per kWh in December 2026.",
        ],
        "source_url": "https://www.mytnb.com.my/tariff/index.html",
        "changes": [{"date": "2025-07-01", "text": "New tariff structure for July 2025 to December 2027."}],
    },
    {
        "id": "green_loan", "version": 2, "name": "Green financing support (GTFS)",
        "authority": "MGTC / CGC / participating banks",
        "effective_from": None, "checked_on": "2026-12-13", "confidence": "official",
        "summary": "A government guarantee on green loans. It currently gives no extra help for solar.",
        "key_rules": [
            "GTFS 5.0 ends on 31 Dec 2026, or earlier if its RM1 billion is used up.",
            "It guarantees 60-80% of the loan, with no interest rebate and no solar-specific support.",
            "A GTFS 6.0 with solar support has been proposed but not announced.",
            "Our loan figures use an indicative bank rate and do not assume this support.",
        ],
        "source_url": "https://www.cgc.com.my/en-us/what-we-do/guarantee/green-technology-financing-scheme-i-5-0/",
        "changes": [{"date": "2026-12-13", "text": "GTFS 5.0 gives no solar support and ends on 31 Dec 2026."}],
    },
]
BY_ID = {p["id"]: p for p in POLICIES}


def versions() -> dict[str, int]:
    return {p["id"]: p["version"] for p in POLICIES}


def updates_since(used: dict[str, int] | None) -> list[dict]:
    """Policies that changed after a report was made."""
    if not used:
        return []
    return [{"id": p["id"], "name": p["name"], "checked_on": p["checked_on"],
             "change": p["changes"][-1]["text"] if p["changes"] else "The rules were updated."}
            for p in POLICIES if p["version"] > used.get(p["id"], p["version"])]
