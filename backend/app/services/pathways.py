"""Which renewable option suits this business - and what still stands in the way?

Every option gets a short list of checks with one of three answers:
  ok    nothing to do
  todo  possible, but someone must do something first
  stop  this option does not work with the facts given
The order is simple and explainable: drop options with a "stop", then sort by the
owner's own goal. Options with unconfirmed rules come last. No hidden score and no AI.
"""
from __future__ import annotations

from .. import tariffs as T
from . import policy, savings

GOALS = ("save_most", "no_upfront", "green_fast")


def _check(id_: str, status: str, text: str, action: str | None = None, who: str | None = None,
           policy_id: str | None = None) -> dict:
    return {"id": id_, "status": status, "text": text, "action": action, "who": who, "policy_id": policy_id}


def _property_checks(site: dict, years_needed: float | None) -> list[dict]:
    owner = site.get("ownership")
    if owner == "owner":
        return [_check("property", "ok", "You own the building.")]
    if owner != "tenant":
        return [_check("property", "todo", "We don't know who owns the building.",
                       "Confirm if you own or rent the premises.", "You")]
    out = []
    agrees = site.get("landlord_agrees")
    if agrees == "no":
        out.append(_check("property", "stop", "The landlord does not agree to panels on the roof.",
                          "Offer a share of the saving, or choose an option that needs no roof.", "You"))
    elif agrees == "yes":
        out.append(_check("property", "todo", "The landlord agrees in principle.",
                          "Get the agreement in writing, including access and removal.", "Landlord"))
    else:
        out.append(_check("property", "todo", "You rent, so the landlord must agree first.",
                          "Ask the landlord for written consent.", "Landlord"))
    left = site.get("lease_years_left")
    if years_needed and left is not None and left < years_needed:
        out.append(_check("lease", "todo",
                          f"Your lease has {left:g} years left, but this needs about {years_needed:g} years.",
                          "Extend the lease or agree who takes over the system.", "Landlord"))
    return out


def _structure() -> dict:
    return _check("structure", "todo", "The roof must be strong enough for panels.",
                  "Get a site visit and a structural check.", "Installer")


def _rooftop_checks(site: dict, limit: dict, kwp: float) -> list[dict]:
    out = []
    kwac = kwp / T.DC_AC_RATIO
    if kwac > limit["max_kwac"] * 1.001:
        out.append(_check("size", "stop",
                          f"The design needs a {kwac:,.0f} kW inverter. ATAP allows {limit['max_kwac']:,.0f} kW here.",
                          f"Reduce the design to {limit['max_kwp']:,.0f} kWp or less.", "You", "atap"))
    elif limit["max_demand_source"] == "estimated":
        out.append(_check("size", "todo",
                          f"Size fits an estimated maximum demand of {limit['max_demand_kw']:,.0f} kW.",
                          "Confirm with 12 months of maximum demand records.", "You", "atap"))
    else:
        out.append(_check("size", "ok",
                          f"Inverter size {kwac:,.0f} kW is within your {limit['max_kwac']:,.0f} kW limit.",
                          policy_id="atap"))
    if site.get("multi_tenant"):
        out.append(_check("multi_tenant", "stop", "Multi-tenant premises cannot join Solar ATAP.",
                          "Look at the Green Electricity Tariff instead.", "You", "atap"))
    if site.get("own_generator"):
        out.append(_check("generator", "stop",
                          "Businesses that also generate power, such as co-generation, cannot join ATAP.",
                          "Ask TNB about self-consumption solar.", "TNB", "atap"))
    if site.get("existing_scheme"):
        out.append(_check("existing", "todo", "You already have a solar arrangement.",
                          "End the current contract before joining ATAP.", "TNB", "atap"))
    if kwac > T.ATAP_STUDY_KWAC:
        out.append(_check("study", "todo", "Above 72 kW, a Connection Assessment Study is needed.",
                          "The installer arranges the study with TNB.", "Installer", "atap"))
    out.append(_structure())
    return out


def _gita() -> dict:
    """Owners can claim GITA; the deadline is the strongest reason to act this month."""
    return _check("gita", "ok", "Tax allowance (GITA): claim 60% of the cost against tax if you pay for it by 31 Dec 2026.",
                  "From 2027, solar on its own is proposed to lose this. Ask your accountant.", "You", "gita")


def _cash_check(capex: int, budget: float | None) -> dict:
    if budget is None:
        return _check("money", "todo", f"You need RM{capex:,} in cash.", "Confirm your cash budget.", "You")
    if budget < capex:
        return _check("money", "stop", f"It costs RM{capex:,}, above your RM{budget:,.0f} budget.",
                      "Use a loan or a zero-upfront lease, or draw a smaller system.", "You")
    return _check("money", "ok", "The cost is within your cash budget.")


def _roof_options(tariff_code: str, monthly_kwh: float, profile: str, sun: list[float], results: dict,
                  site: dict, shade: float) -> list[dict]:
    kwp = results["recommended_kwp"]
    budget = site.get("cash_budget_rm")
    y1 = savings.first_year(tariff_code, kwp, sun, monthly_kwh, profile, shade)
    roof = _rooftop_checks(site, results["atap_limit"], kwp)
    out = []

    buy = results["options"]["purchase"]
    out.append(_within_lease({"id": "buy", "policy_ids": ["atap", "gita", "tariff"], "upfront_rm": buy["capex_rm"],
                "year1_rm": round(y1["saving_rm"] - buy["capex_rm"] * T.OM_RATE),
                "lifetime_rm": buy["lifetime_net_saving_rm"], "npv_rm": buy["npv_rm"],
                "payback_years": buy["payback_years"], "commit_years": None,
                "checks": roof + _property_checks(site, buy["payback_years"]) + [_cash_check(buy["capex_rm"], budget), _gita()]}, buy["cashflow_rm"], site))

    self_funding = results["loan_terms"]["self_funding_years"]
    years = self_funding or T.LOAN_TERMS[-1]
    loan = savings.loan_case(kwp, y1, years)
    if self_funding:
        money = _check("money", "ok", f"Over {years} years, the saving covers the instalment.")
    else:
        money = _check("money", "todo",
                       f"Even over {years} years you pay about RM{-loan['monthly_net_rm']:,} a month more than you save.",
                       "Check that your cash flow can carry this, or draw a smaller system.", "You")
    bank = _check("bank", "todo", "A bank must approve the loan.", "Prepare the document list below.", "Bank", "green_loan")
    owed = max(years - int(years if site.get("lease_years_left") is None else site["lease_years_left"]), 0) * 12 * loan["monthly_instalment_rm"]
    out.append(_within_lease({"id": "loan", "policy_ids": ["atap", "gita", "tariff", "green_loan"], "upfront_rm": 0,
                "year1_rm": loan["monthly_net_rm"] * 12, "lifetime_rm": loan["lifetime_net_saving_rm"],
                "npv_rm": loan["npv_rm"], "payback_years": None, "commit_years": years,
                "checks": roof + _property_checks(site, years) + [money, bank, _gita()]}, loan["cashflow_rm"], site, owed))

    lease = results["options"]["lease"]
    contract = _check("contract", "todo", f"You sign for about {lease['term_years']} years.",
                      "Compare the price, yearly increase and exit terms from two or more companies.", "You")
    out.append(_within_lease({"id": "lease", "policy_ids": ["atap", "tariff"], "upfront_rm": 0,
                "year1_rm": lease["yearly_saving_rm"], "lifetime_rm": lease["term_saving_rm"],
                "npv_rm": lease["npv_rm"], "payback_years": None, "commit_years": lease["term_years"],
                "checks": roof + _property_checks(site, lease["term_years"])
                + [_check("money", "ok", "The solar company pays for the system."), contract]}, lease["cashflow_rm"], site))

    # Self-use only: same roof, no export credit, and not tied to the ATAP entry rules.
    y_self = savings.first_year(tariff_code, kwp, sun, monthly_kwh, profile, shade, export=False)
    solo = savings.purchase_case(kwp, y_self)
    if kwp / T.DC_AC_RATIO >= 1000:
        rules = _check("rules", "todo", "At 1 MW and above, self-use solar needs a battery of at least 1 hour, "
                       "and extra government charges apply.", "Ask the installer to price the battery.", "Installer", "selco")
    else:
        rules = _check("rules", "ok", "Self-use solar has no size limit for businesses below 1 MW.", policy_id="selco")
    out.append(_within_lease({"id": "self_use", "policy_ids": ["selco", "tariff"], "upfront_rm": solo["capex_rm"],
                "year1_rm": round(y_self["saving_rm"] - solo["capex_rm"] * T.OM_RATE),
                "lifetime_rm": solo["lifetime_net_saving_rm"], "npv_rm": solo["npv_rm"],
                "payback_years": solo["payback_years"], "commit_years": None,
                "checks": [rules, _structure()] + _property_checks(site, solo["payback_years"])
                + [_cash_check(solo["capex_rm"], budget)]}, solo["cashflow_rm"], site))
    return out


def _within_lease(o: dict, flows: list[int], site: dict, debt_after: float = 0.0) -> dict:
    """A tenant only gains while they are still in the building, so stop counting when the lease ends."""
    left = site.get("lease_years_left")
    o["cashflow_rm"] = list(flows)  # year 0 to 25, drawn as the "money back" chart on the report
    o["counted_years"] = T.LIFETIME_YEARS if o["id"] != "lease" else T.PPA_TERM_YEARS
    if site.get("ownership") != "tenant" or left is None or left >= o["counted_years"]:
        return o
    years = int(left)
    kept = list(flows[:years + 1])
    kept[-1] -= debt_after
    o["cashflow_rm"] = [round(f) for f in kept]
    o.update(counted_years=years, lifetime_rm=round(sum(kept)), npv_rm=round(savings.npv(kept)))
    if o["payback_years"] is not None and o["payback_years"] > left:
        o["payback_years"] = None
    if o["lifetime_rm"] <= 0:
        o["checks"].append(_check("worth", "stop", f"You would not earn the cost back in the {left:g} years left on your lease.",
                                  "Extend the lease first, or choose an option with no upfront cost.", "You"))
    return o


def _green_tariff(monthly_kwh: float) -> dict:
    blocks = int(monthly_kwh // policy.GET_BLOCK_KWH)
    kwh = blocks * policy.GET_BLOCK_KWH * 12
    premium = kwh * policy.GET_PREMIUM_RM_KWH[3]
    waived = kwh * T.AFA_RM_KWH
    if blocks:
        quota = _check("quota", "todo", "Places are limited.", "Ask TNB if places are open.", "TNB", "get")
    else:
        quota = _check("quota", "stop", "You use less than one 1,000 kWh block a month.", policy_id="get")
    return {"id": "green_tariff", "policy_ids": ["get"], "upfront_rm": 0, "year1_rm": -round(premium),
            "lifetime_rm": None, "npv_rm": None, "payback_years": None, "commit_years": 3, "counted_years": None, "green_kwh_per_year": kwh,
            "checks": [
                _check("roof", "ok", "No roof, landlord consent or installation needed."), quota,
                _check("afa", "todo",
                       f"The extra charge is about RM{premium:,.0f} a year. A fuel adjustment of about RM{waived:,.0f} may be waived.",
                       "Ask TNB to confirm the waiver for your account. The fuel adjustment changes monthly.", "TNB", "get"),
            ]}


def compare(tariff_code: str, monthly_kwh: float, profile: str, monthly_yield: list[float], results: dict,
            site: dict, shade_loss: float = 0.0) -> dict:
    """Compare every option for one business. `results` is the output of savings.analyse."""
    goal = site.get("goal") if site.get("goal") in GOALS else "save_most"
    options = []
    if results.get("feasible"):
        options = _roof_options(tariff_code, monthly_kwh, profile, monthly_yield, results, site, shade_loss)
    options.append(_green_tariff(monthly_kwh))
    for o in options:
        found = {c["status"] for c in o["checks"]}
        o["state"] = "stop" if "stop" in found else "todo" if "todo" in found else "ok"

    def key(o: dict):
        value = o["npv_rm"] if o["npv_rm"] is not None else -1e12
        # An option whose rules we could not confirm never outranks one we could.
        blocked = (o["state"] == "stop", o["id"] == "self_use")
        if goal == "no_upfront":
            return blocked, o["upfront_rm"] > 0, o["id"] == "loan" and o["year1_rm"] < 0, -value
        if goal == "green_fast":
            return blocked, o["id"] != "green_tariff", False, -value
        return blocked, False, False, -value

    options.sort(key=key)
    best = options[0] if options[0]["state"] != "stop" else None
    return {"goal": goal, "options": options, "best_id": best["id"] if best else None,
            "why": _why(best, goal) if best else "Every option has something that stops it. See what to change below."}


def _why(best: dict, goal: str) -> str:
    if best["id"] == "green_tariff":
        if goal == "green_fast":
            return "It is the fastest way to use green electricity, because nothing is installed."
        return "The rooftop options are stopped by the facts you gave, and this one needs no roof."
    if goal == "no_upfront" and best["upfront_rm"] == 0:
        return "It needs no money upfront and gives the best long-term value among those options."
    return "It gives the best long-term value of the options that work for you."


DOCUMENTS = [
    {"id": "ssm", "name": "Company registration (SSM)"},
    {"id": "bills", "name": "Last 12 months of TNB bills, showing maximum demand"},
    {"id": "accounts", "name": "Last 2 years of financial statements"},
    {"id": "bank", "name": "Last 6 months of bank statements"},
    {"id": "quote", "name": "Quotation from a SEDA-registered installer"},
    {"id": "property", "name": "Proof of ownership, or the landlord's written consent"},
    {"id": "approval", "name": "Directors' resolution to take the loan"},
]


def financing(results: dict) -> dict:
    """Can the saving carry the loan, and what will a bank ask for?"""
    if not results.get("feasible"):
        return {"ready": False, "documents": DOCUMENTS}
    loan = results["options"]["loan"]
    yearly = results["year1"]["saving_rm"] - loan["capex_rm"] * T.OM_RATE
    terms = [{**t, "cover_ratio": round(yearly / (t["monthly_instalment_rm"] * 12), 2)}
             for t in results["loan_terms"]["terms"]]
    return {"ready": True, "loan_rm": loan["capex_rm"], "rate_pct": loan["loan_rate_pct"], "terms": terms,
            "self_funding_years": results["loan_terms"]["self_funding_years"], "documents": DOCUMENTS,
            "note": "A typical list. Each bank decides its own documents, rate and approval."}
