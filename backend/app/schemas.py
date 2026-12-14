from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

TariffCode = Literal["LV_GENERAL", "LV_TOU", "MV_GENERAL", "MV_TOU"]
Profile = Literal["office_hours", "two_shift", "continuous"]


class Orm(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class LoginIn(BaseModel):
    email: str
    password: str


class DemoLoginIn(BaseModel):
    role: Literal["installer", "gov"]


class UserOut(Orm):
    id: int
    email: str
    name: str
    role: str
    installer_id: int | None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ParkOut(Orm):
    id: int
    slug: str
    name: str
    district: str
    lat: float
    lng: float
    bbox: list[float]
    industrial_ha: float | None


class RoofOut(Orm):
    method: str
    usable_area_m2: float
    max_panels: int
    max_kwp: float
    yield_kwh_per_kwp: float
    max_annual_kwh: float
    score: str
    imagery_quality: str | None
    details: dict


class BuildingOut(Orm):
    id: int
    park_id: int | None
    source: str
    name: str | None
    address: str | None
    lat: float
    lng: float
    footprint: list | None
    footprint_m2: float | None
    existing_solar: bool | None
    roof: RoofOut | None


class LocateIn(BaseModel):
    lat: float = Field(ge=1.2, le=2.9, description="Latitude within Johor")
    lng: float = Field(ge=102.4, le=104.6, description="Longitude within Johor")


class SearchHit(BaseModel):
    """One answer to a map search. kind: park, roof (a name we know), place (from OpenStreetMap) or point (coordinates or a link)."""

    kind: Literal["park", "roof", "place", "point"]
    label: str
    lat: float
    lng: float
    building_id: int | None = None
    building_name: str | None = None
    park_slug: str | None = None


class BillIn(BaseModel):
    tariff_code: TariffCode
    monthly_kwh: float = Field(gt=0, le=10_000_000)
    max_demand_kw: float | None = Field(default=None, ge=0)
    total_rm: float | None = Field(default=None, ge=0)
    billing_period: str | None = None


class BillOut(Orm):
    id: int
    method: str
    tariff_code: str
    monthly_kwh: float
    max_demand_kw: float | None
    total_rm: float | None
    billing_period: str | None
    extracted: dict
    created_at: datetime
    access_token: str = ""


class SiteIn(BaseModel):
    """What the owner tells us about the business. Everything is optional: unknown stays unknown."""

    ownership: Literal["owner", "tenant"] | None = None
    landlord_agrees: Literal["yes", "no", "asking"] | None = None
    lease_years_left: float | None = Field(default=None, ge=0, le=99)
    multi_tenant: bool | None = None
    own_generator: bool | None = None
    existing_scheme: bool | None = None
    cash_budget_rm: float | None = Field(default=None, ge=0, le=1_000_000_000)
    goal: Literal["save_most", "no_upfront", "green_fast"] = "save_most"


class ObstacleIn(BaseModel):
    """A thing on the roof, in metres east (x) and north (y) of the roof centre."""

    kind: Literal["tank", "unit", "skylight", "block", "zone", "tree"] = "block"
    x: float = Field(ge=-2000, le=2000)
    y: float = Field(ge=-2000, le=2000)
    w: float = Field(gt=0, le=200)
    d: float = Field(gt=0, le=200)
    h: float = Field(ge=0, le=50)


class LayoutIn(BaseModel):
    """A design from the 3D roof designer."""

    panels: int = Field(ge=1, le=60_000)
    shade_loss: float = Field(default=0, ge=0, le=0.8)
    height_m: float = Field(default=9, gt=0, le=100)
    setback_m: float = Field(default=1, ge=0, le=10)
    walkway_every: int = Field(default=10, ge=0, le=50)
    target_panels: int | None = Field(default=None, ge=1, le=60_000)
    obstacles: list[ObstacleIn] = Field(default_factory=list, max_length=60)
    removed: list[str] = Field(default_factory=list, max_length=5000)
    # Panels placed by hand, as "row:col" in the grid. None = the roof is filled automatically.
    placed: list[Annotated[str, Field(max_length=16)]] | None = Field(default=None, max_length=60_000)
    panel_watt: Literal[550, 610, 650] = 550
    portrait: bool = False
    pitch_deg: float = Field(default=0, ge=0, le=15)
    neighbour_height_m: float = Field(default=7, gt=0, le=200)
    # How the panel grid was chosen, and where it starts (a share of one panel step). None = older design.
    direction: Literal["best", "long", "short"] | None = None
    shift_u: float = Field(default=0, ge=0, le=1)
    shift_v: float = Field(default=0, ge=0, le=1)


class ReportIn(BaseModel):
    building_id: int
    bill_id: int | None = None
    bill_token: str | None = None
    site: SiteIn = Field(default_factory=SiteIn)
    layout: LayoutIn | None = None
    # Shown on the report, so anyone with its link can read it.
    company: str | None = Field(default=None, max_length=120)
    # Used when no bill is attached:
    tariff_code: TariffCode = "LV_GENERAL"
    monthly_kwh: float | None = Field(default=None, gt=0)
    max_demand_kw: float | None = None
    profile: Profile = "office_hours"


class ReportOut(Orm):
    public_id: str
    building: BuildingOut
    inputs: dict
    results: dict
    recommended_kwp: float
    annual_saving_rm: float
    created_at: datetime
    policy_updates: list[dict] = Field(default_factory=list)


class InstallerOut(Orm):
    id: int
    name: str
    district: str
    seda_registered: bool
    seda_ref: str | None
    rating: float
    projects_completed: int
    installed_kwp: float
    min_kwp: float
    max_kwp: float
    service_districts: list[str]
    description: str
    is_sample: bool


class MatchOut(InstallerOut):
    match_score: float
    match_reasons: list[str]
    is_demo: bool = False  # the "View as Installer" demo account, shown after the real matches


class QuoteIn(BaseModel):
    report_public_id: str
    installer_id: int
    contact_name: str = Field(min_length=2, max_length=120)
    contact_phone: str = Field(min_length=7, max_length=30)
    company: str | None = Field(default=None, max_length=200)
    message: str | None = Field(default=None, max_length=2000)


ProjectStage = Literal["requested", "site_survey", "proposal", "signed", "atap_submitted", "atap_approved",
                       "installing", "switched_on", "closed"]


class QuoteUpdateOut(Orm):
    stage: str
    note: str | None
    created_at: datetime


class QuoteOut(Orm):
    id: int
    installer_id: int
    contact_name: str
    contact_phone: str
    company: str | None
    message: str | None
    status: str
    quoted_kwp: float | None
    created_at: datetime
    updates: list[QuoteUpdateOut]


class LeadOut(QuoteOut):
    report_public_id: str
    recommended_kwp: float
    annual_saving_rm: float
    building_name: str | None
    park_name: str | None


class ProjectOut(BaseModel):
    """What the SME sees on their report: no contact details, only the installer and the steps."""

    id: int
    installer_name: str
    status: str
    created_at: datetime
    updates: list[QuoteUpdateOut]


class QuoteStatusIn(BaseModel):
    status: ProjectStage
    note: str | None = Field(default=None, max_length=300)
    quoted_kwp: float | None = Field(default=None, gt=0)


class ContactIn(BaseModel):
    contact_name: str = Field(min_length=2, max_length=120)
    contact_phone: str = Field(min_length=7, max_length=30)
    company: str | None = Field(default=None, max_length=200)


class GroupOfferIn(BaseModel):
    rm_per_kwp: float = Field(ge=1000, le=5000)
    note: str | None = Field(default=None, max_length=300)
