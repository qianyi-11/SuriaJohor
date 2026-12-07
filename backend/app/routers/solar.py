"""Bills, solar reports, installers, quote requests and the government dashboard."""
import math
import secrets

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from .. import tariffs
from ..auth import current_user_optional, require_role
from ..config import get_settings
from ..db import get_db
from ..models import ApiUsage, Bill, Building, Installer, Park, QuoteRequest, Report, RoofAssessment, User
from ..schemas import (BillIn, BillOut, InstallerOut, LeadOut, MatchOut, QuoteIn, QuoteOut, QuoteStatusIn,
                       ReportIn, ReportOut)
from ..services import roof as roof_service
from ..services import savings
from ..services.bill_reader import BillReadError, read_bill
from ..services.usage_guard import used_today

router = APIRouter()
MAX_UPLOAD_BYTES = 8 * 1024 * 1024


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


@router.post("/bills/read", response_model=BillOut, tags=["bills"])
async def read_bill_upload(file: UploadFile = File(...), db: Session = Depends(get_db),
                           user: User | None = Depends(current_user_optional)):
    """Upload a TNB bill photo or PDF; Claude reads it. The image is not stored."""
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File too large (max 8 MB)")
    try:
        fields, method = read_bill(content, file.content_type or "")
    except BillReadError as e:
        raise HTTPException(422, str(e))
    if fields.get("tariff_code") == "DOMESTIC":
        raise HTTPException(422, "This is a home (domestic) bill. SuriaJohor is for business premises.")
    norm = _normalise(fields)
    if norm["monthly_kwh"] <= 0:
        raise HTTPException(422, "Couldn't find the kWh on this bill. Enter it manually.")
    bill = Bill(user_id=user.id if user else None, method=method, extracted=fields, **norm)
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill


@router.post("/bills", response_model=BillOut, tags=["bills"])
def create_bill(body: BillIn, db: Session = Depends(get_db),
                user: User | None = Depends(current_user_optional)):
    bill = Bill(user_id=user.id if user else None, method="manual", extracted={}, **body.model_dump())
    db.add(bill)
    db.commit()
    db.refresh(bill)
    return bill


# ---------- reports ----------
def _report(db: Session, public_id: str) -> Report:
    r = db.scalar(select(Report).where(Report.public_id == public_id)
                  .options(selectinload(Report.building).selectinload(Building.roof)))
    if r is None:
        raise HTTPException(404, "Report not found")
    return r


@router.post("/reports", response_model=ReportOut, tags=["reports"])
def create_report(body: ReportIn, db: Session = Depends(get_db),
                  user: User | None = Depends(current_user_optional)):
    b = db.get(Building, body.building_id, options=[selectinload(Building.roof)])
    if b is None:
        raise HTTPException(404, "Building not found")
    roof = roof_service.assess(db, b)

    if body.bill_id:
        bill = db.get(Bill, body.bill_id)
        if bill is None:
            raise HTTPException(404, "Bill not found")
        tariff_code, kwh, md = bill.tariff_code, bill.monthly_kwh, bill.max_demand_kw
    else:
        if not body.monthly_kwh:
            raise HTTPException(422, "Upload a bill or enter monthly kWh")
        tariff_code, kwh, md = body.tariff_code, body.monthly_kwh, body.max_demand_kw

    results = savings.analyse(tariff_code, kwh, md, body.profile, roof.max_kwp,
                              roof.details["monthly_kwh_per_kwp"])
    results["assumptions"] = tariffs.assumptions()
    results["roof_method"] = roof.method
    inputs = {"tariff_code": tariff_code, "monthly_kwh": kwh, "max_demand_kw": md, "profile": body.profile,
              "bill_id": body.bill_id}
    report = Report(public_id=secrets.token_urlsafe(6), building_id=b.id, bill_id=body.bill_id,
                    user_id=user.id if user else None, inputs=inputs, results=results,
                    recommended_kwp=results.get("recommended_kwp", 0),
                    annual_saving_rm=results.get("year1", {}).get("saving_rm", 0))
    db.add(report)
    db.commit()
    return _report(db, report.public_id)


@router.get("/reports/{public_id}", response_model=ReportOut, tags=["reports"])
def get_report(public_id: str, db: Session = Depends(get_db)):
    return _report(db, public_id)


# ---------- installers ----------
@router.get("/installers", response_model=list[InstallerOut], tags=["installers"])
def list_installers(db: Session = Depends(get_db)):
    return db.scalars(select(Installer).order_by(Installer.rating.desc())).all()


@router.get("/reports/{public_id}/matches", response_model=list[MatchOut], tags=["installers"])
def match_installers(public_id: str, db: Session = Depends(get_db)):
    """Rank installers for this project: area served, system size, track record, SEDA status."""
    r = _report(db, public_id)
    park = db.get(Park, r.building.park_id) if r.building.park_id else None
    district = park.district if park else "Johor Bahru"
    kwp = r.recommended_kwp
    out = []
    for i in db.scalars(select(Installer)).all():
        if not (i.min_kwp <= kwp <= i.max_kwp):
            continue
        reasons = []
        local = district in i.service_districts
        if local:
            reasons.append(f"Serves {district}")
        if i.seda_registered:
            reasons.append("SEDA registered PV service provider")
        reasons.append(f"{i.projects_completed} projects, {i.installed_kwp:,.0f} kWp installed")
        score = (0.35 * (i.rating / 5) + 0.25 * (1 if local else 0.3)
                 + 0.25 * min(math.log10(i.projects_completed + 1) / 2.5, 1) + 0.15 * (1 if i.seda_registered else 0))
        out.append(MatchOut(**InstallerOut.model_validate(i).model_dump(), match_score=round(score * 100),
                            match_reasons=reasons))
    out.sort(key=lambda m: m.match_score, reverse=True)
    return out[:5]


# ---------- quote requests ----------
@router.post("/quotes", response_model=QuoteOut, tags=["quotes"])
def request_quote(body: QuoteIn, db: Session = Depends(get_db)):
    r = _report(db, body.report_public_id)
    if db.get(Installer, body.installer_id) is None:
        raise HTTPException(404, "Installer not found")
    q = QuoteRequest(report_id=r.id, installer_id=body.installer_id, contact_name=body.contact_name,
                     contact_phone=body.contact_phone, company=body.company, message=body.message)
    db.add(q)
    db.commit()
    db.refresh(q)
    return q


@router.get("/installer/leads", response_model=list[LeadOut], tags=["quotes"])
def my_leads(db: Session = Depends(get_db), user: User = Depends(require_role("installer"))):
    rows = db.scalars(select(QuoteRequest).where(QuoteRequest.installer_id == user.installer_id)
                      .order_by(QuoteRequest.created_at.desc())
                      .options(selectinload(QuoteRequest.report).selectinload(Report.building))).all()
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
    q.status = body.status
    if body.quoted_kwp:
        q.quoted_kwp = body.quoted_kwp
    db.commit()
    db.refresh(q)
    return q


# ---------- government dashboard ----------
@router.get("/dashboard", tags=["dashboard"])
def dashboard(db: Session = Depends(get_db)):
    """State-level view: the adoption funnel, pipeline in MW, and per-park potential."""
    roofs = db.scalar(select(func.count(RoofAssessment.id))) or 0
    reports = db.scalar(select(func.count(Report.id))) or 0
    quotes = db.scalar(select(func.count(QuoteRequest.id))) or 0
    quoted = db.scalar(select(func.count(QuoteRequest.id)).where(QuoteRequest.status.in_(["quoted", "won"]))) or 0
    won_q = db.execute(select(func.count(QuoteRequest.id), func.coalesce(func.sum(Report.recommended_kwp), 0))
                       .join(Report, Report.id == QuoteRequest.report_id)
                       .where(QuoteRequest.status == "won")).one()
    pipeline_kwp = db.scalar(select(func.coalesce(func.sum(Report.recommended_kwp), 0))
                             .join(QuoteRequest, QuoteRequest.report_id == Report.id)) or 0
    parks = []
    for p in db.scalars(select(Park).order_by(Park.name)).all():
        kwp, n = db.execute(select(func.coalesce(func.sum(RoofAssessment.max_kwp), 0), func.count(RoofAssessment.id))
                            .join(Building, Building.id == RoofAssessment.building_id)
                            .where(Building.park_id == p.id, Building.existing_solar.isnot(True))).one()
        existing = db.scalar(select(func.count(Building.id)).where(Building.park_id == p.id,
                                                                   Building.existing_solar.is_(True))) or 0
        n_reports = db.scalar(select(func.count(Report.id)).join(Building, Building.id == Report.building_id)
                              .where(Building.park_id == p.id)) or 0
        parks.append({"slug": p.slug, "name": p.name, "district": p.district, "roofs": n,
                      "existing_solar": existing, "untapped_mwp": round(kwp / 1000, 2), "reports": n_reports})
    tariff_mix = dict(db.execute(select(Bill.tariff_code, func.count(Bill.id)).group_by(Bill.tariff_code)).all())
    s = get_settings()
    usage = {
        "google_solar_today": used_today(db, "google_solar_building_insights"),
        "google_solar_daily_cap": s.google_solar_daily_cap,
        "google_configured": bool(s.google_maps_api_key),
        "claude_configured": bool(s.anthropic_api_key),
    }
    return {
        "funnel": [
            {"stage": "Roofs scanned", "count": roofs},
            {"stage": "Solar reports", "count": reports},
            {"stage": "Quote requests", "count": quotes},
            {"stage": "Quotes sent", "count": quoted},
            {"stage": "Projects won", "count": won_q[0]},
        ],
        "pipeline_mwp": round(pipeline_kwp / 1000, 3),
        "won_mwp": round(won_q[1] / 1000, 3),
        "parks": parks,
        "tariff_mix": tariff_mix,
        "api_usage": usage,
    }


@router.get("/assumptions", tags=["meta"])
def get_assumptions():
    """Every tariff and cost assumption used in the savings maths, with sources."""
    return tariffs.assumptions()


@router.get("/usage", tags=["meta"])
def api_usage(db: Session = Depends(get_db)):
    rows = db.scalars(select(ApiUsage).order_by(ApiUsage.day.desc()).limit(30)).all()
    return [{"service": r.service, "day": r.day, "count": r.count} for r in rows]
