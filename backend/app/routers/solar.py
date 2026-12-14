"""Bills, solar reports, installers, quote requests and the government dashboard."""
import math
import secrets

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from .. import tariffs
from ..auth import DEMO_ACCOUNTS, bill_token_matches, create_bill_token, current_user_optional, require_role
from ..config import get_settings
from ..db import get_db
from ..models import (CLOSED, PROJECT_STEPS, ApiUsage, Bill, Building, GroupMember, GroupOffer, Installer, Park,
                      QuoteRequest, Report, RoofAssessment, User)
from ..schemas import (BillIn, BillOut, ContactIn, GroupOfferIn, InstallerOut, LayoutIn, LeadOut, MatchOut, ProjectOut,
                       QuoteIn, QuoteOut, QuoteStatusIn, QuoteUpdateOut, ReportIn, ReportOut)
from ..services import groups, pathways, policy, projects
from ..services import roof as roof_service
from ..services import savings
from ..services.bill_reader import SUPPORTED_MEDIA, BillReadError, read_bill
from ..services.usage_guard import QuotaExceeded, consume

router = APIRouter()
MAX_UPLOAD_BYTES = 4 * 1024 * 1024  # Vercel refuses requests above 4.5 MB


# ---------- bills ----------
def _normalise(fields: dict) -> dict:
    """Turn the billing period's kWh into a 30.4-day month."""
    kwh = float(fields.get("total_kwh") or 0)
    days = int(fields.get("billing_days") or 0)
    if days and 20 <= days <= 40:
        kwh = kwh * 30.4 / days
    tariff = fields.get("tariff_code")
    if tariff not in tariffs.TARIFFS:
        tariff = "LV_GENERAL"
    return {"tariff_code": tariff, "monthly_kwh": round(kwh, 1),
            "max_demand_kw": float(fields.get("max_demand_kw") or 0) or None,
            "total_rm": float(fields.get("total_amount_rm") or 0) or None,
            "billing_period": fields.get("billing_period")}


def _bill_out(db: Session, bill: Bill) -> BillOut:
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return BillOut.model_validate(bill).model_copy(update={"access_token": create_bill_token(bill.id)})


@router.post("/bills/read", response_model=BillOut, tags=["bills"])
def read_bill_upload(file: UploadFile = File(...), db: Session = Depends(get_db),
                     user: User | None = Depends(current_user_optional)):
    """Upload a TNB bill photo or PDF; Claude reads it. The image is not stored."""
    if file.content_type not in SUPPORTED_MEDIA:
        raise HTTPException(422, "Upload a photo (JPG or PNG) or a PDF.")
    content = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File too large (max 4 MB)")
    s = get_settings()
    if s.anthropic_api_key:
        try:
            consume(db, "claude_bill_reading", s.claude_daily_cap)
        except QuotaExceeded:
            raise HTTPException(429, "The AI bill reader has reached today's limit. Enter the numbers manually.")
    try:
        fields, method = read_bill(content, file.content_type or "")
    except BillReadError as e:
        raise HTTPException(422, str(e))
    if fields.get("tariff_code") == "DOMESTIC":
        raise HTTPException(422, "This is a home (domestic) bill. SuriaJohor is for business premises.")
    norm = _normalise(fields)
    if norm["monthly_kwh"] <= 0:
        raise HTTPException(422, "Couldn't find the kWh on this bill. Enter it manually.")
    return _bill_out(db, Bill(user_id=user.id if user else None, method=method, extracted=fields, **norm))


@router.post("/bills", response_model=BillOut, tags=["bills"])
def create_bill(body: BillIn, db: Session = Depends(get_db),
                user: User | None = Depends(current_user_optional)):
    return _bill_out(db, Bill(user_id=user.id if user else None, method="manual", extracted={}, **body.model_dump()))


# ---------- reports ----------
def _report(db: Session, public_id: str) -> Report:
    r = db.scalar(select(Report).where(Report.public_id == public_id)
                  .options(selectinload(Report.building).selectinload(Building.roof)))
    if r is None:
        raise HTTPException(404, "Report not found")
    return r


def _report_out(r: Report) -> ReportOut:
    updates = policy.updates_since(r.results.get("policy_versions"))
    return ReportOut.model_validate(r).model_copy(update={"policy_updates": updates})


def _check_fits_roof(b: Building, layout: LayoutIn) -> None:
    if b.footprint_m2 and layout.panels * tariffs.PANEL_TYPES_M2[layout.panel_watt] > b.footprint_m2:
        raise HTTPException(422, "This design has more panels than the roof can hold.")


def _make_report(db: Session, b: Building, inputs: dict, bill_id: int | None, user_id: int | None) -> ReportOut:
    """Run the whole analysis and store it. Reports are never changed, only followed by new ones."""
    roof = roof_service.assess(db, b)
    layout = inputs.get("layout")
    design_kwp, shade = None, 0.0
    if layout:
        design_kwp = round(layout["panels"] * layout.get("panel_watt", tariffs.PANEL_WATT) / 1000, 2)
        shade = layout["shade_loss"]
    tariff_code, kwh, profile = inputs["tariff_code"], inputs["monthly_kwh"], inputs["profile"]
    sun = roof.details["monthly_kwh_per_kwp"]
    results = savings.analyse(tariff_code, kwh, inputs["max_demand_kw"], profile, roof.max_kwp, sun,
                              design_kwp=design_kwp, shade_loss=shade)
    if layout and results.get("feasible"):
        results["panels"] = layout["panels"]
    results["pathways"] = pathways.compare(tariff_code, kwh, profile, sun, results, inputs["site"], shade)
    results["financing"] = pathways.financing(results)
    results["policy_versions"] = policy.versions()
    results["assumptions"] = tariffs.assumptions()
    results["roof_method"] = roof.method
    report = Report(public_id=secrets.token_urlsafe(6), building_id=b.id, bill_id=bill_id, user_id=user_id,
                    inputs=inputs, results=results, recommended_kwp=results.get("recommended_kwp", 0),
                    annual_saving_rm=results.get("year1", {}).get("saving_rm", 0))
    db.add(report)
    db.commit()
    return _report_out(_report(db, report.public_id))


@router.post("/reports", response_model=ReportOut, tags=["reports"])
def create_report(body: ReportIn, db: Session = Depends(get_db),
                  user: User | None = Depends(current_user_optional)):
    b = db.get(Building, body.building_id, options=[selectinload(Building.roof)])
    if b is None:
        raise HTTPException(404, "Building not found")
    if body.bill_id:
        bill = db.get(Bill, body.bill_id)
        mine = bill is not None and (bill_token_matches(body.bill_token, bill.id)
                                     or (user is not None and bill.user_id == user.id))
        if not mine:
            raise HTTPException(404, "Bill not found")
        tariff_code, kwh, md = bill.tariff_code, bill.monthly_kwh, bill.max_demand_kw
    else:
        if not body.monthly_kwh:
            raise HTTPException(422, "Upload a bill or enter monthly kWh")
        tariff_code, kwh, md = body.tariff_code, body.monthly_kwh, body.max_demand_kw
    inputs = {"tariff_code": tariff_code, "monthly_kwh": kwh, "max_demand_kw": md, "profile": body.profile,
              "site": body.site.model_dump(), "layout": body.layout.model_dump() if body.layout else None,
              "company": (body.company or "").strip() or None}
    if body.layout:
        _check_fits_roof(b, body.layout)
        # The roof was drawn before we knew the bill, so bring it down to what Solar ATAP allows and say so.
        allowed = savings.atap_limit(md, kwh, body.profile)["max_kwp"]
        most = max(1, math.floor(allowed * 1000 / body.layout.panel_watt))
        if body.layout.panels > most:
            inputs["design_reduced_from"] = body.layout.panels
            inputs["layout"].update(panels=most, target_panels=most)
    return _make_report(db, b, inputs, body.bill_id, user.id if user else None)


@router.post("/reports/{public_id}/redesign", response_model=ReportOut, tags=["reports"])
def redesign(public_id: str, body: LayoutIn, db: Session = Depends(get_db)):
    """Same business, new roof design. The original report stays as it was."""
    old = _report(db, public_id)
    _check_fits_roof(old.building, body)
    inputs = {"site": {}, **old.inputs, "layout": body.model_dump(), "redesign_of": public_id}
    inputs.pop("design_reduced_from", None)
    return _make_report(db, old.building, inputs, old.bill_id, old.user_id)


@router.get("/reports/{public_id}", response_model=ReportOut, tags=["reports"])
def get_report(public_id: str, db: Session = Depends(get_db)):
    return _report_out(_report(db, public_id))


@router.get("/policies", tags=["meta"])
def list_policies():
    """Every policy we rely on, with its version and the day it was last checked."""
    return policy.POLICIES


# ---------- installers ----------
@router.get("/installers", response_model=list[InstallerOut], tags=["installers"])
def list_installers(db: Session = Depends(get_db)):
    # Sample installers stay in the database for old demo quotes, but are no longer offered.
    return db.scalars(select(Installer).where(Installer.is_sample.is_(False)).order_by(Installer.name)).all()


# Johor districts that share a border, for "is the installer's office nearby?".
NEXT_DOOR = {
    "Johor Bahru": ("Kulai", "Kota Tinggi", "Pontian"),
    "Kulai": ("Johor Bahru", "Kota Tinggi", "Pontian", "Kluang"),
    "Batu Pahat": ("Kluang", "Muar", "Pontian"),
    "Kluang": ("Kulai", "Batu Pahat", "Kota Tinggi", "Mersing", "Segamat", "Muar", "Pontian"),
}


@router.get("/reports/{public_id}/matches", response_model=list[MatchOut], tags=["installers"])
def match_installers(public_id: str, db: Session = Depends(get_db)):
    """Rank installers for this project from facts we can source (100 points):
    - office nearby: 40 same district, 30 next-door district, 10 elsewhere in Johor;
    - proven Johor factory work: up to 30, full marks at 1 MWp or more of named jobs;
    - SEDA registered: 20;
    - right size: 10 if its named jobs are at least this big, or its published size range fits.
    Installers whose published size range does not fit are left out."""
    r = _report(db, public_id)
    park = db.get(Park, r.building.park_id) if r.building.park_id else None
    district = park.district if park else "Johor Bahru"
    kwp = r.recommended_kwp
    out = []
    for i in db.scalars(select(Installer).where(Installer.is_sample.is_(False))).all():
        if not (i.min_kwp <= kwp <= i.max_kwp):
            continue
        local = i.district == district
        near = district in NEXT_DOOR.get(i.district, ())
        reasons = [f"Johor office in {i.district}" + (" (your district)" if local else " (next door)" if near else "")]
        if i.seda_registered:
            reasons.append("SEDA registered PV service provider")
        if i.projects_completed:
            jobs = f"{i.projects_completed} named Johor factory job" + ("s" if i.projects_completed > 1 else "")
            reasons.append(jobs + (f", {i.installed_kwp:,.0f} kWp" if i.installed_kwp else ""))
        proven = max(0.3, min(i.installed_kwp / 1000, 1.0)) if i.projects_completed else 0.0
        right_size = i.installed_kwp >= kwp or i.max_kwp < 100_000
        if right_size:
            reasons.append("Has done jobs this size" if i.installed_kwp >= kwp else
                           f"Takes {i.min_kwp:,.0f}-{i.max_kwp:,.0f} kWp systems")
        score = ((0.40 if local else 0.30 if near else 0.10) + 0.30 * proven
                 + (0.20 if i.seda_registered else 0) + (0.10 if right_size else 0))
        out.append(MatchOut(**InstallerOut.model_validate(i).model_dump(), match_score=round(score * 100),
                            match_reasons=reasons))
    out.sort(key=lambda m: m.match_score, reverse=True)
    out = out[:5]
    demo = _demo_installer(db)
    if demo is not None:
        # Not ranked: it's there so a demo can request a quote, then "View as Installer" to receive it.
        out.append(MatchOut(**InstallerOut.model_validate(demo).model_dump(), match_score=0,
                            match_reasons=["Demo account: request a quote, then switch to View as Installer"],
                            is_demo=True))
    return out


def _demo_installer(db: Session) -> Installer | None:
    """The installer the "View as Installer" demo login works for, while demo login is on."""
    if not get_settings().demo_login:
        return None
    user = db.scalar(select(User).where(User.email == DEMO_ACCOUNTS["installer"]))
    return db.get(Installer, user.installer_id) if user is not None and user.installer_id else None


# ---------- quote requests ----------
@router.post("/quotes", response_model=QuoteOut, tags=["quotes"])
def request_quote(body: QuoteIn, db: Session = Depends(get_db)):
    r = _report(db, body.report_public_id)
    if db.get(Installer, body.installer_id) is None:
        raise HTTPException(404, "Installer not found")
    q = QuoteRequest(report_id=r.id, installer_id=body.installer_id, contact_name=body.contact_name,
                     contact_phone=body.contact_phone, company=body.company, message=body.message)
    projects.move(q, "requested")
    db.add(q)
    db.commit()
    db.refresh(q)
    return q


@router.get("/reports/{public_id}/projects", response_model=list[ProjectOut], tags=["quotes"])
def report_projects(public_id: str, db: Session = Depends(get_db)):
    """Track my project: where each quote request on this report has got to, as the installer updates it."""
    r = _report(db, public_id)
    rows = db.scalars(select(QuoteRequest).where(QuoteRequest.report_id == r.id).order_by(QuoteRequest.id)
                      .options(selectinload(QuoteRequest.installer), selectinload(QuoteRequest.updates))).all()
    return [ProjectOut(id=q.id, installer_name=q.installer.name, status=q.status, created_at=q.created_at,
                       updates=[QuoteUpdateOut.model_validate(u) for u in q.updates]) for q in rows]


# ---------- park group buying ----------
@router.get("/reports/{public_id}/group", tags=["groups"])
def report_group(public_id: str, db: Session = Depends(get_db)):
    """The report's park group: how many factories joined, the price band together, and installers' offers."""
    return groups.for_report(db, _report(db, public_id))


@router.post("/reports/{public_id}/group/join", tags=["groups"])
def join_group(public_id: str, db: Session = Depends(get_db)):
    r = _report(db, public_id)
    if r.building.park_id is None:
        raise HTTPException(422, "This roof is not in an industrial park")
    groups.join(db, r)
    db.commit()
    return groups.for_report(db, r)


@router.post("/reports/{public_id}/group/offers/{offer_id}/accept", response_model=QuoteOut, tags=["groups"])
def accept_group_offer(public_id: str, offer_id: int, body: ContactIn, db: Session = Depends(get_db)):
    """Accepting a group price sends the installer a normal quote request, which then shows in Track my project."""
    r = _report(db, public_id)
    me = db.scalar(select(GroupMember).where(GroupMember.report_id == r.id))
    offer = db.get(GroupOffer, offer_id)
    if me is None or offer is None or offer.park_id != me.park_id:
        raise HTTPException(404, "Offer not found for this group")
    if me.accepted_offer_id is not None:
        raise HTTPException(409, "You already accepted a group offer")
    me.accepted_offer_id = offer.id
    q = QuoteRequest(report_id=r.id, installer_id=offer.installer_id, contact_name=body.contact_name,
                     contact_phone=body.contact_phone, company=body.company,
                     message=f"Accepted the {offer.installer.name} group price of RM{offer.rm_per_kwp:,.0f}/kWp",
                     quoted_kwp=r.recommended_kwp)
    projects.move(q, "requested")
    db.add(q)
    db.commit()
    db.refresh(q)
    return q


@router.get("/installer/groups", tags=["groups"])
def my_groups(db: Session = Depends(get_db), user: User = Depends(require_role("installer"))):
    return groups.for_installer(db, user.installer_id)


@router.put("/installer/groups/{slug}/offer", tags=["groups"])
def offer_group_price(slug: str, body: GroupOfferIn, db: Session = Depends(get_db),
                      user: User = Depends(require_role("installer"))):
    park = db.scalar(select(Park).where(Park.slug == slug))
    if park is None or groups.summary(db, park.id)["members"] < groups.MIN_FOR_INSTALLERS:
        raise HTTPException(404, "Group not found")
    offer = db.scalar(select(GroupOffer).where(GroupOffer.park_id == park.id,
                                               GroupOffer.installer_id == user.installer_id))
    if offer is None:
        offer = GroupOffer(park_id=park.id, installer_id=user.installer_id, rm_per_kwp=body.rm_per_kwp)
        db.add(offer)
    offer.rm_per_kwp, offer.note = body.rm_per_kwp, (body.note or "").strip() or None
    db.commit()
    return next(g for g in groups.for_installer(db, user.installer_id) if g["park_slug"] == slug)


@router.get("/installer/leads", response_model=list[LeadOut], tags=["quotes"])
def my_leads(db: Session = Depends(get_db), user: User = Depends(require_role("installer"))):
    rows = db.scalars(select(QuoteRequest).where(QuoteRequest.installer_id == user.installer_id)
                      .order_by(QuoteRequest.created_at.desc())
                      .options(selectinload(QuoteRequest.report).selectinload(Report.building),
                               selectinload(QuoteRequest.updates))).all()
    leads = []
    for q in rows:
        b = q.report.building
        park = db.get(Park, b.park_id) if b.park_id else None
        leads.append(LeadOut(**QuoteOut.model_validate(q).model_dump(), report_public_id=q.report.public_id,
                             recommended_kwp=q.report.recommended_kwp,
                             annual_saving_rm=q.report.annual_saving_rm,
                             building_name=b.name, park_name=park.name if park else None))
    return leads


@router.patch("/quotes/{quote_id}", response_model=QuoteOut, tags=["quotes"])
def update_quote(quote_id: int, body: QuoteStatusIn, db: Session = Depends(get_db),
                 user: User = Depends(require_role("installer"))):
    q = db.get(QuoteRequest, quote_id)
    if q is None or q.installer_id != user.installer_id:
        raise HTTPException(404, "Lead not found")
    projects.move(q, body.status, body.note)
    if body.quoted_kwp:
        q.quoted_kwp = body.quoted_kwp
    db.commit()
    db.refresh(q)
    return q


# ---------- government dashboard ----------
@router.get("/dashboard", tags=["dashboard"])
def dashboard(db: Session = Depends(get_db)):
    """State-level view: untapped solar on real roofs in each park, and what has happened on SuriaJohor."""
    hidden = roof_service.hidden_ids(db)
    roofs = db.scalar(select(func.count(RoofAssessment.id)).where(RoofAssessment.building_id.notin_(hidden))) or 0
    reports = db.scalar(select(func.count(Report.id))) or 0
    quotes = db.scalar(select(func.count(QuoteRequest.id))) or 0
    at_step = dict(db.execute(select(QuoteRequest.status, func.count(QuoteRequest.id))
                              .group_by(QuoteRequest.status)).all())
    signed = db.execute(select(func.count(QuoteRequest.id), func.coalesce(func.sum(Report.recommended_kwp), 0))
                        .join(Report, Report.id == QuoteRequest.report_id)
                        .where(QuoteRequest.status.in_(projects.SIGNED_OR_LATER))).one()
    pipeline_kwp = db.scalar(select(func.coalesce(func.sum(Report.recommended_kwp), 0))
                             .join(QuoteRequest, QuoteRequest.report_id == Report.id)) or 0
    group_rows = db.execute(select(GroupMember.park_id, GroupMember.kwp)).all()
    parks = []
    for p in db.scalars(select(Park).order_by(Park.name)).all():
        pot = roof_service.park_potential(db, p.id)
        n_reports = db.scalar(select(func.count(Report.id)).join(Building, Building.id == Report.building_id)
                              .where(Building.park_id == p.id)) or 0
        parks.append({"slug": p.slug, "name": p.name, "district": p.district, "lat": p.lat, "lng": p.lng,
                      "reports": n_reports, **pot})
    # Every report has a tariff, whether the bill was uploaded or typed in by hand.
    tariff_mix: dict[str, int] = {}
    for inputs in db.scalars(select(Report.inputs)).all():
        code = (inputs or {}).get("tariff_code")
        if code:
            tariff_mix[code] = tariff_mix.get(code, 0) + 1
    return {
        # What has happened on SuriaJohor so far, from roof to signed project.
        "steps": [
            {"key": "roofs", "count": roofs},
            {"key": "reports", "count": reports},
            {"key": "quote_requests", "count": quotes},
            {"key": "signed", "count": signed[0]},
            {"key": "switched_on", "count": at_step.get("switched_on", 0)},
        ],
        # Where projects are now: shows where they get stuck, e.g. waiting for ATAP approval.
        "projects_at": [{"key": k, "count": at_step.get(k, 0)} for k in PROJECT_STEPS],
        "projects_closed": at_step.get(CLOSED, 0),
        "groups": {"factories": len(group_rows), "parks": len({p for p, _ in group_rows}),
                   "mwp": round(sum(k for _, k in group_rows) / 1000, 3)},
        "pipeline_mwp": round(pipeline_kwp / 1000, 3),
        "signed_mwp": round(signed[1] / 1000, 3),
        "parks": parks,
        "tariff_mix": tariff_mix,
    }


@router.get("/assumptions", tags=["meta"])
def get_assumptions():
    """Every tariff and cost assumption used in the savings maths, with sources."""
    return tariffs.assumptions()


@router.get("/usage", tags=["meta"])
def api_usage(db: Session = Depends(get_db)):
    rows = db.scalars(select(ApiUsage).order_by(ApiUsage.day.desc()).limit(30)).all()
    return [{"service": r.service, "day": r.day, "count": r.count} for r in rows]
