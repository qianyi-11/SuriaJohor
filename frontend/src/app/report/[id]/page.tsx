"use client";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";

import { FinancingCard, PathwaysCard, PolicyNotice } from "@/components/Pathways";
import { MapsLink } from "@/components/MapsLink";
import { ProjectTracker } from "@/components/ProjectTracker";
import { Badge, Button, Card, ErrorBox, LinkButton, Spinner, Stat } from "@/components/ui";
import { api, type Match, type MonthRow, type Project, type Report } from "@/lib/api";
import { MONTHS, num, rm } from "@/lib/format";
import { fill, useI18n } from "@/lib/i18n";
import { bestGrid, layoutRoof, type LayoutSettings, type Obstacle } from "@/lib/roof";
import { useSite } from "@/lib/useSite";

const RoofScene = dynamic(() => import("@/components/RoofScene"), { ssr: false });
const NO_OBSTACLES: Obstacle[] = [];

function MonthlyChart({ months, selfLabel, exportLabel }: { months: MonthRow[]; selfLabel: string; exportLabel: string }) {
  const max = Math.max(...months.map((m) => m.solar_kwh), 1);
  const H = 160;
  return (
    <div>
      <div className="flex h-[180px] items-end gap-2">
        {months.map((m) => {
          const selfH = (m.self_kwh / max) * H;
          const expH = (m.export_kwh / max) * H;
          return (
            <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${MONTHS[m.month - 1]}: ${num(m.self_kwh)} kWh used, ${num(m.export_kwh)} kWh exported, ${rm(m.saving_rm)} saved`}>
              <div className="flex w-full flex-col justify-end" style={{ height: H }}>
                <div className="w-full rounded-t bg-sky-300" style={{ height: expH }} />
                <div className={`w-full bg-emerald-500 ${expH < 1 ? "rounded-t" : ""}`} style={{ height: selfH }} />
              </div>
              <span className="text-[10px] text-slate-500">{MONTHS[m.month - 1]}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-emerald-500" />{selfLabel}</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-sky-300" />{exportLabel}</span>
      </div>
    </div>
  );
}

function QuoteForm({ reportId, ownCompany, installer, onDone }: { reportId: string; ownCompany: string; installer: Match; onDone: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState(ownCompany);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function send() {
    setBusy(true); setErr(null);
    try {
      await api.requestQuote({ report_public_id: reportId, installer_id: installer.id, contact_name: name, contact_phone: phone, company });
      onDone();
    } catch (e) { setErr((e as Error).message); setBusy(false); }
  }
  return (
    <div className="mt-3 grid gap-2 md:grid-cols-3">
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder={t("q_name")} value={name} onChange={(e) => setName(e.target.value)} />
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder={t("q_phone")} value={phone} onChange={(e) => setPhone(e.target.value)} />
      <input className="rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder={t("q_company")} value={company} onChange={(e) => setCompany(e.target.value)} />
      {err && <div className="md:col-span-3"><ErrorBox message={err} /></div>}
      <Button className="md:col-span-3" onClick={send} disabled={busy || name.length < 2 || phone.length < 7}>{t("q_send")}</Button>
    </div>
  );
}

/** Track my project: every quote request on this report, moved on by the installer step by step. */
function ProjectsCard({ projects }: { projects: Project[] }) {
  const { t } = useI18n();
  return (
    <Card className="ring-2 ring-emerald-200">
      <h2 className="font-semibold">{t("pt_title")}</h2>
      <p className="mt-1 text-sm text-slate-600">{t("pt_intro")}</p>
      <div className="mt-4 divide-y divide-slate-100">
        {projects.map((p) => (
          <div key={p.id} className="py-4 first:pt-0 last:pb-0">
            <p className="mb-3 text-sm font-medium">{fill(t("pt_with"), { name: p.installer_name })}</p>
            <ProjectTracker status={p.status} updates={p.updates} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function RoofCard({ report }: { report: Report }) {
  const { t } = useI18n();
  const site = useSite(report.building);
  const saved = report.inputs.layout;
  const drawn = useMemo(() => {
    if (!site) return null;
    const plain: LayoutSettings = { setback_m: 1, walkway_every: 10, obstacles: NO_OBSTACLES, removed: [], target_panels: report.results.panels };
    const design: LayoutSettings = saved ?? { ...plain, ...bestGrid(site.outline, plain) };
    return { portrait: design.portrait, layout: layoutRoof(site.outline, report.building.lat, design, site.neighbours) };
  }, [site, saved, report]);
  if (!site || !drawn) return null;
  const { layout, portrait } = drawn;
  return (
    <Card className="overflow-hidden p-0!">
      <div className="h-[380px]">
        <RoofScene outline={site.outline} origin={site.origin} neighbours={site.neighbours} neighbourHeight={saved?.neighbour_height_m}
          pitch={saved?.pitch_deg} portrait={portrait} lat={report.building.lat} height={saved?.height_m ?? 9} layout={layout}
          obstacles={saved?.obstacles ?? NO_OBSTACLES} month={2} hour={10} label={t("ds_title")} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <span className="text-slate-600">{num(layout.panels.length)} {t("roof_panels")}{report.results.shade_loss_pct ? ` · ${num(report.results.shade_loss_pct, 1)}% ${t("ds_shade_loss")}` : ""} · {t("ds_heights")}</span>
        <LinkButton href={`/design/${report.building.id}?report=${report.public_id}`} variant="dark" className="print:hidden">{t("ds_edit")}</LinkButton>
      </div>
    </Card>
  );
}

function ReportView() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<Report | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [sent, setSent] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);

  useEffect(() => {
    api.report(id).then(setReport).catch((e) => setError(e.message));
    api.matches(id).then(setMatches).catch(() => setMatches([]));
    // Pick up the installer's latest step whenever the SME comes back to this tab.
    const load = () => api.projects(id).then(setProjects).catch(() => {});
    load();
    const onShow = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", load);
    return () => { document.removeEventListener("visibilitychange", onShow); window.removeEventListener("focus", load); };
  }, [id]);

  if (error) return <div className="p-8"><ErrorBox message={error} /></div>;
  if (!report) return <div className="p-8"><Spinner label={t("loading")} /></div>;
  const r = report.results;
  if (!r.feasible) return <div className="p-8"><ErrorBox message={r.reason ?? "Not feasible"} /></div>;

  const url = typeof window !== "undefined" ? window.location.href : "";
  const shareText = `SuriaJohor solar report${report.inputs.company ? ` for ${report.inputs.company}` : ""}: ${num(r.recommended_kwp, 0)} kWp, save ${rm(r.year1.monthly_saving_rm)}/month, payback ${r.options.purchase.payback_years} years. ${url}`;
  const { purchase, lease, loan } = r.options;
  const a = r.assumptions as Record<string, number> & { as_of: string; sources: { item: string; url: string }[] };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">{report.building.name ?? `${t("roof_unnamed")} #${report.building.id}`} · {r.tariff_label} · {r.profile_label}</p>
          <h1 className="text-2xl font-semibold">{t("new_title")}</h1>
          {report.inputs.company && <p className="text-lg font-medium break-words">{report.inputs.company}</p>}
          <MapsLink building={report.building} />
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer"
            className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500">{t("rep_share")}</a>
          <Button variant="dark" onClick={() => window.print()}>{t("rep_pdf")}</Button>
          <Button variant="ghost" onClick={() => { navigator.clipboard.writeText(url); setCopied(true); }}>{copied ? "✓" : t("rep_copy")}</Button>
        </div>
      </div>

      <Card className="grid grid-cols-2 gap-6 md:grid-cols-4">
        <Stat value={`${num(r.recommended_kwp, 0)} kWp`} label={`${report.inputs.layout ? t("rep_design") : t("rep_recommended")} · ${num(r.panels)} ${t("roof_panels")}`} />
        <Stat value={rm(r.year1.monthly_saving_rm)} label={`${t("rep_saving")} · ${num(r.year1.bill_reduction_pct, 0)}% ${t("rep_bill_cut")}`} accent />
        <Stat value={`${purchase.payback_years ?? "–"} ${t("rep_years")}`} label={t("rep_payback")} />
        <Stat value={num(r.co2_tonnes_per_year, 0)} label={t("rep_co2")} />
      </Card>

      {report.inputs.design_reduced_from && (
        <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 ring-1 ring-amber-300">{t("rep_reduced")} {num(report.inputs.design_reduced_from)} → {num(r.panels)} {t("roof_panels")}</p>
      )}
      {r.atap_limit && r.limited_by === "atap" && (
        <p className="text-sm text-slate-600">{t("rep_limited")} {num(r.atap_limit.max_kwp, 0)} kWp{r.atap_limit.max_demand_source === "estimated" ? ` (${t("ds_estimated")})` : ""}. {t("rep_roof_fits")} {num(r.roof_max_kwp, 0)} kWp.</p>
      )}
      {projects.length > 0 && <ProjectsCard projects={projects} />}
      {report.building.footprint && r.pathways && <RoofCard report={report} />}
      {r.pathways && <PathwaysCard data={r.pathways} />}
      {r.financing && <FinancingCard data={r.financing} reportId={report.public_id} />}
      {r.pathways && <PolicyNotice updates={report.policy_updates} />}

      {!r.pathways && <div>
        <h2 className="mb-3 text-lg font-semibold">{t("rep_options")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <h3 className="font-semibold">{t("opt_buy")}</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_capex")}</dt><dd className="font-medium">{rm(purchase.capex_rm)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("rep_payback")}</dt><dd className="font-medium">{purchase.payback_years} {t("rep_years")}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_irr")}</dt><dd className="font-medium">{purchase.irr_pct}%</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_25y")}</dt><dd className="font-medium text-emerald-600">{rm(purchase.lifetime_net_saving_rm)}</dd></div>
            </dl>
          </Card>
          <Card>
            <h3 className="font-semibold">{t("opt_lease")}</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_capex")}</dt><dd className="font-medium">RM0</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_yearly")}</dt><dd className="font-medium">{rm(lease.yearly_saving_rm)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_term")}</dt><dd className="font-medium">{lease.term_years} {t("rep_years")}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Total</dt><dd className="font-medium text-emerald-600">{rm(lease.term_saving_rm)}</dd></div>
            </dl>
          </Card>
          <Card>
            <h3 className="font-semibold">{t("opt_loan")}</h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_instal")}</dt><dd className="font-medium">{rm(loan.monthly_instalment_rm)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("rep_saving")}</dt><dd className="font-medium">{rm(loan.monthly_saving_rm)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_net")}</dt><dd className={`font-medium ${loan.monthly_net_rm >= 0 ? "text-emerald-600" : "text-red-600"}`}>{rm(loan.monthly_net_rm)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">{t("opt_term")}</dt><dd className="font-medium">{loan.loan_years} {t("rep_years")} @ {loan.loan_rate_pct}%</dd></div>
            </dl>
          </Card>
        </div>
      </div>}

      <Card>
        <h2 className="mb-4 font-semibold">{t("rep_monthly")}</h2>
        <MonthlyChart months={r.year1.months} selfLabel={`${t("rep_self")} · ${r.year1.self_consumption_pct}%`} exportLabel={t("rep_export")} />
      </Card>

      <Card className="print:hidden">
        <h2 className="font-semibold">{t("rep_installers")}</h2>
        <div className="mt-3 divide-y divide-slate-100">
          {matches.length === 0 && <p className="text-sm text-slate-500">—</p>}
          {matches.map((m) => (
            <div key={m.id} className="py-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{m.name}</span>
                {m.seda_registered && <Badge tone="green">{t("seda_badge")}</Badge>}
                {m.is_sample && <Badge tone="amber">{t("sample_badge")}</Badge>}
                <span className="text-sm text-slate-500">★ {m.rating.toFixed(1)}</span>
                <span className="ml-auto text-sm font-semibold text-slate-700">{m.match_score}% match</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{m.match_reasons.join(" · ")}</p>
              {sent.includes(m.id) ? (
                <p className="mt-2 text-sm font-medium text-emerald-600">✓ {t("rep_quote_sent")}</p>
              ) : open === m.id ? (
                <QuoteForm reportId={report.public_id} ownCompany={report.inputs.company ?? ""} installer={m} onDone={() => { setSent([...sent, m.id]); setOpen(null); api.projects(id).then(setProjects).catch(() => {}); }} />
              ) : (
                <Button variant="ghost" className="mt-2" onClick={() => setOpen(m.id)}>{t("rep_quote")}</Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <details className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">
        <summary className="cursor-pointer font-semibold">{t("rep_assumptions")}</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-slate-600">
          <li>Roof: {r.roof_method === "google_solar" ? "Google Solar API roof scan" : "estimated from building outline (65% usable), confirmed on site by the installer"}; up to {num(r.roof_max_kwp)} kWp.</li>
          <li>Solar yield: PVGIS v5.3 for this location, 10° tilt, 14% system losses.</li>
          <li>Solar used on site saves the full tariff (energy + capacity + network + AFA {a.afa_rm_kwh} RM/kWh) plus the {(a.kwtbb_rate * 100).toFixed(1)}% KWTBB levy.</li>
          <li>Surplus exported under Solar ATAP is credited at an average SMP of RM{a.smp_rm_kwh}/kWh, same month only, for the first 10 years.</li>
          <li>System sized for at least 70% self-use. Cost {rm(purchase.capex_rm)} ({rm(purchase.capex_rm / r.recommended_kwp)}/kWp), O&amp;M {(a.om_rate * 100).toFixed(0)}%/yr, {(a.degradation * 100).toFixed(1)}%/yr panel degradation, inverter replacement in year 12.</li>
          <li>Lease: {(a.ppa_discount * 100).toFixed(0)}% discount on the solar value for {a.ppa_term_years} years. Loan: {(a.loan_rate * 100).toFixed(1)}% over {a.loan_years} years.</li>
          <li>Tariffs as of {a.as_of}. Indicative — installers confirm with a site visit and a firm quote.</li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-3">
          {a.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="text-sky-700 underline">{s.item}</a>)}
        </div>
      </details>
    </div>
  );
}

export default function ReportPage() {
  return <Suspense fallback={<div className="p-8"><Spinner /></div>}><ReportView /></Suspense>;
}
