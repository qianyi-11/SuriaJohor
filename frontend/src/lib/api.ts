// Typed client for the SuriaJohor FastAPI backend.
import type { Obstacle } from "./roof";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type Role = "sme" | "installer" | "gov";
export type TariffCode = "LV_GENERAL" | "LV_TOU" | "MV_GENERAL" | "MV_TOU";
export type Profile = "office_hours" | "two_shift" | "continuous";

export interface User { id: number; email: string; name: string; role: Role; installer_id: number | null }
export interface Park {
  id: number; slug: string; name: string; district: string; lat: number; lng: number;
  bbox: [number, number, number, number]; industrial_ha: number | null;
}
export interface Roof {
  method: "footprint_estimate" | "google_solar"; usable_area_m2: number; max_panels: number; max_kwp: number;
  yield_kwh_per_kwp: number; max_annual_kwh: number; score: "high" | "medium" | "low";
  imagery_quality: string | null; details: Record<string, unknown>;
}
export interface Building {
  id: number; park_id: number | null; source: string; name: string | null; address: string | null;
  lat: number; lng: number; footprint: [number, number][] | null; footprint_m2: number | null;
  existing_solar: boolean | null; roof: Roof | null;
}
export interface ParkSummary {
  park: Park; roofs_assessed: number; roofs_with_existing_solar: number; untapped_mwp: number;
  untapped_gwh_per_year: number; potential_saving_rm_per_year: number; co2_tonnes_per_year: number; note: string;
}
export interface Bill {
  id: number; method: "claude" | "manual" | "demo"; tariff_code: TariffCode; monthly_kwh: number;
  max_demand_kw: number | null; total_rm: number | null; billing_period: string | null;
  extracted: Record<string, unknown>; created_at: string; access_token: string;
}
export type Goal = "save_most" | "no_upfront" | "green_fast";
export interface SiteAnswers {
  ownership: "owner" | "tenant" | null; landlord_agrees: "yes" | "no" | "asking" | null; lease_years_left: number | null;
  multi_tenant: boolean | null; own_generator: boolean | null; existing_scheme: boolean | null;
  cash_budget_rm: number | null; goal: Goal;
}
/** A map search answer: a roof we know by name, a place from OpenStreetMap, or a point from coordinates or a link. */
export interface SearchHit {
  kind: "park" | "roof" | "place" | "point"; label: string; lat: number; lng: number;
  building_id: number | null; building_name: string | null; park_slug: string | null;
}
export interface LayoutInput {
  panels: number; shade_loss: number; height_m: number; setback_m: number; walkway_every: number;
  target_panels: number | null; obstacles: Obstacle[]; removed: string[];
  /** Panels placed by hand, by their place in the grid. null or missing: fill the roof automatically. */
  placed?: string[] | null;
  /** Missing in designs saved before these tools existed. */
  panel_watt?: number; portrait?: boolean; pitch_deg?: number; neighbour_height_m?: number;
  /** null: keep the saved grid as it is. */
  direction?: "best" | "long" | "short" | null; shift_u?: number; shift_v?: number;
}
export type CheckStatus = "ok" | "todo" | "stop";
export interface Check { id: string; status: CheckStatus; text: string; action: string | null; who: string | null; policy_id: string | null }
export interface PathOption {
  id: "buy" | "loan" | "lease" | "self_use" | "green_tariff"; state: CheckStatus; upfront_rm: number; year1_rm: number;
  lifetime_rm: number | null; npv_rm: number | null; payback_years: number | null; commit_years: number | null; counted_years?: number | null; checks: Check[];
  /** Money in and out for year 0 to 25 (reports made before this was added do not have it). */
  cashflow_rm?: number[];
}
export interface Pathways { goal: Goal; options: PathOption[]; best_id: PathOption["id"] | null; why: string }
export interface Financing {
  ready: boolean; loan_rm?: number; rate_pct?: number; self_funding_years?: number | null; note?: string;
  terms?: { loan_years: number; monthly_instalment_rm: number; monthly_net_rm: number; cover_ratio: number }[];
  documents: { id: string; name: string }[];
}
export interface AtapLimit { max_demand_kw: number; max_demand_source: "bill" | "estimated"; max_kwac: number; max_kwp: number }
export interface PolicyUpdate { id: string; name: string; checked_on: string; change: string }
export interface Policy {
  id: string; version: number; name: string; authority: string; effective_from: string | null; checked_on: string;
  confidence: "official" | "reported" | "confirm"; summary: string; key_rules: string[]; source_url: string;
  changes: { date: string; text: string }[];
}
export interface Purchase { capex_rm: number; payback_years: number | null; irr_pct: number | null; npv_rm: number; lifetime_net_saving_rm: number ; cashflow_rm?: number[] }
export interface Lease { capex_rm: number; yearly_saving_rm: number; term_years: number; term_saving_rm: number ; cashflow_rm?: number[] }
export interface Loan { capex_rm: number; monthly_instalment_rm: number; monthly_saving_rm: number; monthly_net_rm: number; loan_years: number; loan_rate_pct: number ; cashflow_rm?: number[] }
export interface MonthRow { month: number; solar_kwh: number; self_kwh: number; export_kwh: number; saving_rm: number }
export interface ReportResults {
  feasible: boolean; reason?: string; recommended_kwp: number; panels: number; roof_max_kwp: number;
  current_monthly_bill_rm: number;
  // Added with the 3D designer; older saved reports do not have these.
  atap_limit?: AtapLimit; limited_by?: "atap" | "roof"; shade_loss_pct?: number; inverter_kwac?: number;
  pathways?: Pathways; financing?: Financing;
  year1: { solar_kwh: number; self_kwh: number; export_kwh: number; saving_rm: number; monthly_saving_rm: number;
    bill_reduction_pct: number | null; self_consumption_pct: number; solar_fraction_pct: number; months: MonthRow[] };
  co2_tonnes_per_year: number;
  options: { purchase: Purchase; lease: Lease; loan: Loan };
  size_curve: { kwp: number; npv_rm: number; payback_years: number | null; self_consumption_ratio: number }[];
  profile_label: string; tariff_label: string; roof_method: string;
  assumptions: Record<string, unknown> & { as_of: string; sources: { item: string; url: string }[] };
}
export interface Report {
  public_id: string; building: Building; results: ReportResults;
  inputs: { tariff_code: TariffCode; monthly_kwh: number; max_demand_kw: number | null; profile: Profile; site?: SiteAnswers; layout?: LayoutInput | null; design_reduced_from?: number; company?: string | null };
  recommended_kwp: number; annual_saving_rm: number; created_at: string; policy_updates: PolicyUpdate[];
}
export interface Installer {
  id: number; name: string; district: string; seda_registered: boolean; seda_ref: string | null; rating: number;
  projects_completed: number; installed_kwp: number; min_kwp: number; max_kwp: number; service_districts: string[];
  description: string; is_sample: boolean;
}
export interface Match extends Installer { match_score: number; match_reasons: string[]; is_demo?: boolean }
/** From quote request to switch-on, as a Malaysian installer runs a commercial solar job. */
export const PROJECT_STEPS = ["requested", "site_survey", "proposal", "signed", "atap_submitted", "atap_approved",
  "installing", "switched_on"] as const;
export type ProjectStep = (typeof PROJECT_STEPS)[number];
export type ProjectStage = ProjectStep | "closed";
export interface ProjectUpdate { stage: ProjectStage; note: string | null; created_at: string }
/** A quote request as the SME sees it on their report: the installer and the steps, no contact details. */
export interface Project { id: number; installer_name: string; status: ProjectStage; created_at: string; updates: ProjectUpdate[] }
export interface Lead {
  id: number; installer_id: number; contact_name: string; contact_phone: string; company: string | null;
  message: string | null; status: ProjectStage; quoted_kwp: number | null; created_at: string; updates: ProjectUpdate[];
  report_public_id: string; recommended_kwp: number; annual_saving_rm: number; building_name: string | null;
  park_name: string | null;
}
export type StepKey = "roofs" | "reports" | "quote_requests" | "signed" | "switched_on";
export interface ParkPotential {
  slug: string; name: string; district: string; lat: number; lng: number; roofs: number; existing_solar: number;
  untapped_mwp: number; untapped_gwh_per_year: number; saving_rm_per_year: number; co2_tonnes_per_year: number; reports: number;
}
export interface Dashboard {
  steps: { key: StepKey; count: number }[]; pipeline_mwp: number; signed_mwp: number;
  projects_at: { key: ProjectStep; count: number }[]; projects_closed: number;
  groups: { factories: number; parks: number; mwp: number };
  parks: ParkPotential[];
  tariff_mix: Record<string, number>;
}

/** How a roof ranks in its park, and the business roofs within reach_km of it. */
export interface Neighbours {
  park_roofs: number; rank: number | null; top_percent: number | null; reach_km: number; near_roofs: number;
  near_with_solar: number; near_with_report: number; near_untapped_mwp: number; near_saving_rm_per_year: number;
  group_members?: number; group_mwp?: number;
}

/** Park group buying: one price from an installer for every factory in the park group. */
export interface GroupOffer {
  id: number; installer_name: string; seda_registered: boolean; is_sample: boolean; rating: number; rm_per_kwp: number; note: string | null;
  below_pct: number;
}
interface GroupSize { park_slug: string; park_name: string; members: number; total_kwp: number; sample_members: number; group_rm_per_kwp: number | null }
/** The report's park group as the SME sees it: counts and sizes only, never other members' names. */
export interface Group extends GroupSize {
  joined: boolean; accepted_offer_id: number | null; my_kwp: number; alone_rm_per_kwp: number; with_me_rm_per_kwp: number;
  offers: GroupOffer[];
}
export interface InstallerGroup extends GroupSize {
  district: string; sizes_kwp: number[]; my_offer: { rm_per_kwp: number; note: string | null } | null; accepted: number;
}
export interface Contact { contact_name: string; contact_phone: string; company?: string }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // the server refuses more (Vercel's limit is 4.5 MB)

/** Phone photos are often 3-8 MB. A 2000 px JPEG is still sharp enough to read a bill, and fits the limit. */
async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
    if (scale === 1 && file.size <= 1_500_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file; // the browser can't decode it here; let the server decide
  }
}

const TOKEN_KEY = "sj_token";
export const tokenStore = {
  get: () => (typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => window.localStorage.setItem(TOKEN_KEY, t),
  clear: () => window.localStorage.removeItem(TOKEN_KEY),
};

/** FastAPI's field errors as one short line, e.g. "Contact phone: at most 30 characters", never raw JSON. */
function plainDetail(detail: unknown): string {
  if (!Array.isArray(detail)) return "Please check your entry and try again.";
  return detail.slice(0, 3).map((d: { loc?: (string | number)[]; msg?: string }) => {
    const field = [...(d.loc ?? [])].reverse().find((x) => typeof x === "string" && !["body", "query", "path"].includes(x));
    const msg = (d.msg ?? "Invalid value").replace(/^(Value error, |String should have |List should have )/, "");
    const name = typeof field === "string" ? field.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : null;
    return name ? `${name}: ${msg}` : msg;
  }).join(". ");
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(0, "Can't reach the SuriaJohor server. Is the backend running?");
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = await res.json();
      msg = typeof body.detail === "string" ? body.detail : plainDetail(body.detail);
    } catch { /* keep statusText */ }
    throw new ApiError(res.status, msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ access_token: string; user: User }>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  demoLogin: (role: "installer" | "gov") =>
    request<{ access_token: string; user: User }>("/auth/demo", { method: "POST", body: JSON.stringify({ role }) }),
  // Wakes the server (it sleeps when unused), so the next click is fast. Errors don't matter here.
  wake: () => { fetch(`${API_URL}/health`).catch(() => {}); },
  me: () => request<User>("/auth/me"),
  parks: () => request<Park[]>("/parks"),
  parkSummary: (slug: string) => request<ParkSummary>(`/parks/${slug}/summary`),
  parkGeojsonUrl: (slug: string) => `${API_URL}/parks/${slug}/buildings.geojson`,
  building: (id: number) => request<Building>(`/buildings/${id}`),
  neighbours: (id: number) => request<Neighbours>(`/buildings/${id}/neighbours`),
  search: (q: string) => request<SearchHit[]>(`/search?q=${encodeURIComponent(q)}`),
  locate: (lat: number, lng: number) => request<Building>("/buildings/locate", { method: "POST", body: JSON.stringify({ lat, lng }) }),
  readBill: async (file: File) => {
    const small = await shrinkPhoto(file);
    if (small.size > MAX_UPLOAD_BYTES) throw new ApiError(413, "File too large (max 4 MB). Take a photo of the bill instead.");
    const fd = new FormData();
    fd.append("file", small);
    return request<Bill>("/bills/read", { method: "POST", body: fd });
  },
  createBill: (b: { tariff_code: TariffCode; monthly_kwh: number; max_demand_kw?: number | null }) =>
    request<Bill>("/bills", { method: "POST", body: JSON.stringify(b) }),
  createReport: (r: { building_id: number; bill_id?: number | null; bill_token?: string; site?: SiteAnswers; layout?: LayoutInput | null; company?: string | null; tariff_code?: TariffCode; monthly_kwh?: number; max_demand_kw?: number | null; profile: Profile }) =>
    request<Report>("/reports", { method: "POST", body: JSON.stringify(r) }),
  report: (id: string) => request<Report>(`/reports/${id}`),
  redesign: (id: string, layout: LayoutInput) =>
    request<Report>(`/reports/${id}/redesign`, { method: "POST", body: JSON.stringify(layout) }),
  policies: () => request<Policy[]>("/policies"),
  matches: (id: string) => request<Match[]>(`/reports/${id}/matches`),
  installers: () => request<Installer[]>("/installers"),
  requestQuote: (q: { report_public_id: string; installer_id: number; contact_name: string; contact_phone: string; company?: string; message?: string }) =>
    request<{ id: number }>("/quotes", { method: "POST", body: JSON.stringify(q) }),
  group: (reportId: string) => request<Group | null>(`/reports/${reportId}/group`),
  joinGroup: (reportId: string) => request<Group>(`/reports/${reportId}/group/join`, { method: "POST" }),
  acceptGroupOffer: (reportId: string, offerId: number, c: Contact) =>
    request<{ id: number }>(`/reports/${reportId}/group/offers/${offerId}/accept`, { method: "POST", body: JSON.stringify(c) }),
  installerGroups: () => request<InstallerGroup[]>("/installer/groups"),
  offerGroupPrice: (slug: string, rm_per_kwp: number, note?: string) =>
    request<InstallerGroup>(`/installer/groups/${slug}/offer`, { method: "PUT", body: JSON.stringify({ rm_per_kwp, note: note || null }) }),
  projects: (reportId: string) => request<Project[]>(`/reports/${reportId}/projects`),
  leads: () => request<Lead[]>("/installer/leads"),
  moveProject: (id: number, status: ProjectStage, note?: string) =>
    request<Lead>(`/quotes/${id}`, { method: "PATCH", body: JSON.stringify({ status, note: note || null }) }),
  dashboard: () => request<Dashboard>("/dashboard"),
};

// A roof design made before the report exists waits in this browser tab.
const draftKey = (buildingId: number) => `sj_design_${buildingId}`;
export function saveDraft(buildingId: number, layout: LayoutInput) {
  try { sessionStorage.setItem(draftKey(buildingId), JSON.stringify(layout)); } catch { /* the report then picks the size */ }
}
export function loadDraft(buildingId: number): LayoutInput | null {
  try { return JSON.parse(sessionStorage.getItem(draftKey(buildingId)) ?? "null"); } catch { return null; }
}
export function clearDraft(buildingId: number) {
  try { sessionStorage.removeItem(draftKey(buildingId)); } catch { /* nothing to clear */ }
}
