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
        "effective_from": "2026-01-01", "checked_on": "2026-12-07", "confidence": "official",
        "summary": "Put solar on your own roof, use it first, and get bill credit for the surplus.",
        "key_rules": [
            "Inverter size up to 100% of your average maximum demand, and never above 1,000 kW.",
            "Surplus is credited at the average market price (SMP), in the same month only.",
            "The credit arrangement lasts up to 10 years. After that the system is for your own use.",
            "Above 72 kW, TNB needs a Connection Assessment Study, paid by the applicant.",
            "Multi-tenant consumers and consumers who also generate power (such as co-generation) cannot apply.",
        ],
        "source_url": "https://www.seda.gov.my/reportal/wp-content/uploads/2025/12/GUIDELINES-FOR-SOLAR-ACCELERATED.pdf",
        "changes": [{"date": "2026-01-01", "text": "Solar ATAP started."}],
    },
    {
        "id": "selco", "version": 1, "name": "Self-consumption solar (SELCO)", "authority": "Energy Commission",
        "effective_from": None, "checked_on": "2026-12-07", "confidence": "confirm",
        "summary": "Solar for your own use only. Nothing is sold to the grid.",
        "key_rules": [
            "No export to the grid, so surplus solar is not paid for.",
            "Larger systems need a grid study. Check the latest guideline for size and battery rules.",
        ],
        "source_url": "https://www.st.gov.my/resources/guidelines-solar-photovoltaic-self-consumption-peninsular-malaysia-june-2026",
        "changes": [],
    },
    {
        "id": "get", "version": 1, "name": "Green Electricity Tariff (GET)", "authority": "TNB",
        "effective_from": "2025-07-01", "checked_on": "2026-12-07", "confidence": "reported",
        "summary": "Buy green electricity through your TNB bill. Nothing is installed.",
        "key_rules": [
            "Extra charge of 5, 4 or 3 sen per kWh for a 1, 2 or 3-year subscription.",
            "Businesses subscribe in blocks of 1,000 kWh.",
            "Green units are reported to be exempt from the monthly fuel adjustment (AFA).",
            "Subscribers receive renewable energy certificates, useful for customers who ask for ESG proof.",
            "Places are limited and given first come, first served.",
        ],
        "source_url": "https://paultan.org/2026/07/01/green-energy-tariff-how-to-subscribe-to-get-to-avoid-paying-afa-in-your-tnb-electricity-bill/",
        "changes": [{"date": "2025-07-01", "text": "The extra charge was cut to 3-5 sen per kWh."}],
    },
    {
        "id": "tariff", "version": 1, "name": "TNB business tariff (RP4)", "authority": "Energy Commission / TNB",
        "effective_from": "2025-07-01", "checked_on": "2026-11-27", "confidence": "reported",
        "summary": "The electricity prices used to work out your saving.",
        "key_rules": [
            "Low-voltage users pay for energy, capacity and network by the kWh, so solar saves all three.",
            "Medium-voltage users pay capacity and network on maximum demand, which solar may not reduce.",
            "The fuel adjustment (AFA) changes every month.",
        ],
        "source_url": "https://www.mytnb.com.my/tariff/index.html",
        "changes": [{"date": "2025-07-01", "text": "New tariff structure for July 2025 to December 2027."}],
    },
    {
        "id": "green_loan", "version": 1, "name": "Green financing support (GTFS)",
        "authority": "MGTC / participating banks",
        "effective_from": None, "checked_on": "2026-12-07", "confidence": "confirm",
        "summary": "A government scheme that has guaranteed part of green loans.",
        "key_rules": [
            "We could not confirm that the current round covers solar. Ask the bank before relying on it.",
            "Our loan figures use an indicative bank rate and do not assume this support.",
        ],
        "source_url": "https://www.mgtc.gov.my/our-services/green-technology-financing-scheme",
        "changes": [],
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
