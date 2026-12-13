"""Park group buying: factories in one park ask for one price together, so the bigger order gets a lower price.

The saving comes from the same price bands every report uses (tariffs.CAPEX_TIERS_RM_PER_KWP): a bigger total
system falls into a cheaper band. Members only ever see counts and sizes, never each other's names or contacts.
"""
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from .. import tariffs
from ..models import GroupMember, GroupOffer, Park, Report

MIN_FOR_INSTALLERS = 2  # installers see a group once two factories have joined


def summary(db: Session, park_id: int) -> dict:
    n, kwp, samples = db.execute(
        select(func.count(GroupMember.id), func.coalesce(func.sum(GroupMember.kwp), 0),
               func.coalesce(func.sum(case((GroupMember.is_sample, 1), else_=0)), 0))
        .where(GroupMember.park_id == park_id)).one()
    return {"members": n, "total_kwp": round(kwp, 1), "sample_members": int(samples or 0),
            "group_rm_per_kwp": tariffs.capex_per_kwp(kwp) if n else None}


def for_report(db: Session, r: Report) -> dict | None:
    """The report's park group as the SME sees it: size, price band, offers, and whether they joined."""
    park = db.get(Park, r.building.park_id) if r.building.park_id else None
    if park is None:
        return None
    me = db.scalar(select(GroupMember).where(GroupMember.report_id == r.id))
    s = summary(db, park.id)
    with_me = s["total_kwp"] + (0 if me else r.recommended_kwp)
    alone = tariffs.capex_per_kwp(r.recommended_kwp)
    offers = db.scalars(select(GroupOffer).where(GroupOffer.park_id == park.id).order_by(GroupOffer.rm_per_kwp)).all()
    return {
        "park_slug": park.slug, "park_name": park.name, **s,
        "joined": me is not None, "accepted_offer_id": me.accepted_offer_id if me else None,
        "my_kwp": r.recommended_kwp, "alone_rm_per_kwp": alone,
        "with_me_rm_per_kwp": tariffs.capex_per_kwp(with_me),
        "offers": [{"id": o.id, "installer_name": o.installer.name, "seda_registered": o.installer.seda_registered,
                    "rating": o.installer.rating, "is_sample": o.installer.is_sample, "rm_per_kwp": o.rm_per_kwp, "note": o.note,
                    "below_pct": round((alone - o.rm_per_kwp) / alone * 100, 1)} for o in offers],
    }


def join(db: Session, r: Report, is_sample: bool = False) -> GroupMember:
    me = db.scalar(select(GroupMember).where(GroupMember.report_id == r.id))
    if me is None:
        me = GroupMember(park_id=r.building.park_id, report_id=r.id, kwp=r.recommended_kwp, is_sample=is_sample)
        db.add(me)
    return me


def for_installer(db: Session, installer_id: int) -> list[dict]:
    """Groups big enough to price, with each factory's size (no names) and this installer's own offer."""
    out = []
    for park in db.scalars(select(Park).order_by(Park.name)).all():
        s = summary(db, park.id)
        if s["members"] < MIN_FOR_INSTALLERS:
            continue
        sizes = db.scalars(select(GroupMember.kwp).where(GroupMember.park_id == park.id)
                           .order_by(GroupMember.kwp.desc())).all()
        mine = db.scalar(select(GroupOffer).where(GroupOffer.park_id == park.id,
                                                  GroupOffer.installer_id == installer_id))
        accepted = db.scalar(select(func.count(GroupMember.id)).where(
            GroupMember.accepted_offer_id == mine.id)) if mine else 0
        out.append({"park_slug": park.slug, "park_name": park.name, "district": park.district, **s,
                    "sizes_kwp": [round(k) for k in sizes],
                    "my_offer": {"rm_per_kwp": mine.rm_per_kwp, "note": mine.note} if mine else None,
                    "accepted": accepted})
    return out
