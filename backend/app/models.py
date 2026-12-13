"""Database tables.

Geometry is stored as GeoJSON-style coordinate lists so the same schema works
on SQLite (local) and Supabase Postgres (production) without PostGIS.
"""
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20))  # sme | installer | gov
    password_hash: Mapped[str] = mapped_column(String(255))
    installer_id: Mapped[int | None] = mapped_column(ForeignKey("installers.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Park(Base):
    __tablename__ = "parks"
    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    district: Mapped[str] = mapped_column(String(120))
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    bbox: Mapped[list] = mapped_column(JSON)  # [south, west, north, east]
    industrial_ha: Mapped[float | None] = mapped_column(Float, nullable=True)
    buildings: Mapped[list["Building"]] = relationship(back_populates="park")


class Building(Base):
    __tablename__ = "buildings"
    id: Mapped[int] = mapped_column(primary_key=True)
    park_id: Mapped[int | None] = mapped_column(ForeignKey("parks.id"), index=True, nullable=True)
    source: Mapped[str] = mapped_column(String(30))  # osm | microsoft | google | user
    source_ref: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)
    name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    footprint: Mapped[list | None] = mapped_column(JSON, nullable=True)  # [[lng, lat], ...]
    footprint_m2: Mapped[float | None] = mapped_column(Float, nullable=True)
    existing_solar: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    park: Mapped[Park | None] = relationship(back_populates="buildings")
    roof: Mapped["RoofAssessment | None"] = relationship(back_populates="building", uselist=False)


class RoofAssessment(Base):
    """Solar potential of one roof. One row per building; re-assessing replaces it."""

    __tablename__ = "roof_assessments"
    id: Mapped[int] = mapped_column(primary_key=True)
    building_id: Mapped[int] = mapped_column(ForeignKey("buildings.id"), unique=True)
    method: Mapped[str] = mapped_column(String(30))  # footprint_estimate | google_solar
    usable_area_m2: Mapped[float] = mapped_column(Float)
    max_panels: Mapped[int] = mapped_column(Integer)
    max_kwp: Mapped[float] = mapped_column(Float)
    yield_kwh_per_kwp: Mapped[float] = mapped_column(Float)
    max_annual_kwh: Mapped[float] = mapped_column(Float)
    score: Mapped[str] = mapped_column(String(10))  # high | medium | low
    imagery_quality: Mapped[str | None] = mapped_column(String(20), nullable=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    building: Mapped[Building] = relationship(back_populates="roof")


class Bill(Base):
    """Fields read from an electricity bill. The bill image itself is never stored."""

    __tablename__ = "bills"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    method: Mapped[str] = mapped_column(String(20))  # claude | manual | demo
    tariff_code: Mapped[str] = mapped_column(String(20))
    monthly_kwh: Mapped[float] = mapped_column(Float)
    max_demand_kw: Mapped[float | None] = mapped_column(Float, nullable=True)
    total_rm: Mapped[float | None] = mapped_column(Float, nullable=True)
    billing_period: Mapped[str | None] = mapped_column(String(60), nullable=True)
    extracted: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = mapped_column(primary_key=True)
    public_id: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    building_id: Mapped[int] = mapped_column(ForeignKey("buildings.id"))
    bill_id: Mapped[int | None] = mapped_column(ForeignKey("bills.id"), nullable=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    inputs: Mapped[dict] = mapped_column(JSON)
    results: Mapped[dict] = mapped_column(JSON)
    recommended_kwp: Mapped[float] = mapped_column(Float)
    annual_saving_rm: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    building: Mapped[Building] = relationship()


class Installer(Base):
    __tablename__ = "installers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255))
    district: Mapped[str] = mapped_column(String(120))
    seda_registered: Mapped[bool] = mapped_column(Boolean, default=False)
    seda_ref: Mapped[str | None] = mapped_column(String(60), nullable=True)
    rating: Mapped[float] = mapped_column(Float, default=0)
    projects_completed: Mapped[int] = mapped_column(Integer, default=0)
    installed_kwp: Mapped[float] = mapped_column(Float, default=0)
    min_kwp: Mapped[float] = mapped_column(Float, default=5)
    max_kwp: Mapped[float] = mapped_column(Float, default=1000)
    service_districts: Mapped[list] = mapped_column(JSON, default=list)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    description: Mapped[str] = mapped_column(Text, default="")
    is_sample: Mapped[bool] = mapped_column(Boolean, default=True)


class QuoteRequest(Base):
    __tablename__ = "quote_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id"))
    installer_id: Mapped[int] = mapped_column(ForeignKey("installers.id"), index=True)
    contact_name: Mapped[str] = mapped_column(String(255))
    contact_phone: Mapped[str] = mapped_column(String(40))
    company: Mapped[str | None] = mapped_column(String(255), nullable=True)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="requested")  # one of PROJECT_STEPS or "closed"
    quoted_kwp: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    report: Mapped[Report] = relationship()
    installer: Mapped[Installer] = relationship()
    updates: Mapped[list["QuoteUpdate"]] = relationship(order_by="QuoteUpdate.id", cascade="all, delete-orphan")


# From quote request to switch-on, as a Malaysian installer runs a commercial solar job.
PROJECT_STEPS = ("requested", "site_survey", "proposal", "signed", "atap_submitted", "atap_approved",
                 "installing", "switched_on")
CLOSED = "closed"  # the SME or the installer is not going ahead


class QuoteUpdate(Base):
    """One step change on a project, with the date, so the SME sees a timeline like a parcel tracker."""

    __tablename__ = "quote_updates"
    id: Mapped[int] = mapped_column(primary_key=True)
    quote_id: Mapped[int] = mapped_column(ForeignKey("quote_requests.id"), index=True)
    stage: Mapped[str] = mapped_column(String(20))
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ApiUsage(Base):
    """Daily call counter per paid API - our own hard stop before any charge."""

    __tablename__ = "api_usage"
    __table_args__ = (UniqueConstraint("service", "day"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    service: Mapped[str] = mapped_column(String(40))
    day: Mapped[str] = mapped_column(String(10))  # YYYY-MM-DD (UTC)
    count: Mapped[int] = mapped_column(Integer, default=0)


class GroupMember(Base):
    """A factory that joined its park's group quote. Other members never see who it is."""

    __tablename__ = "group_members"
    id: Mapped[int] = mapped_column(primary_key=True)
    park_id: Mapped[int] = mapped_column(ForeignKey("parks.id"), index=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id"), unique=True)
    kwp: Mapped[float] = mapped_column(Float)
    accepted_offer_id: Mapped[int | None] = mapped_column(ForeignKey("group_offers.id"), nullable=True)
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class GroupOffer(Base):
    """One installer's price per kWp for every factory in a park group."""

    __tablename__ = "group_offers"
    __table_args__ = (UniqueConstraint("park_id", "installer_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    park_id: Mapped[int] = mapped_column(ForeignKey("parks.id"), index=True)
    installer_id: Mapped[int] = mapped_column(ForeignKey("installers.id"))
    rm_per_kwp: Mapped[float] = mapped_column(Float)
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    installer: Mapped[Installer] = relationship()
