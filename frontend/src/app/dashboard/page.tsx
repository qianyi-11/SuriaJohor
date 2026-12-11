"use client";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";

import { STAGE_LABEL } from "@/components/ProjectTracker";
import { Badge, Card, ErrorBox, Spinner, Stat } from "@/components/ui";
import { api, type Dashboard, type StepKey } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { fill, useI18n, type TKey } from "@/lib/i18n";

const ParkMap = dynamic(() => import("@/components/ParkMap"), { ssr: false });

const TARIFF_LABEL: Record<string, string> = { LV_GENERAL: "LV General", LV_TOU: "LV Time-of-Use", MV_GENERAL: "MV General" };
const STEP: Record<StepKey, TKey> = {
  roofs: "step_roofs", reports: "step_reports", quote_requests: "step_quote_requests", signed: "step_signed", switched_on: "step_switched_on",
};

/** Johor's untapped solar on real roofs, park by park, and what has happened on SuriaJohor. */
export default function DashboardPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.dashboard().then(setD).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="p-8"><ErrorBox message={error} /></div>;
  if (!d) return <div className="p-8"><Spinner label={t("loading")} /></div>;
  const parks = [...d.parks].sort((a, b) => b.untapped_mwp - a.untapped_mwp);
  const sum = (k: "untapped_mwp" | "saving_rm_per_year" | "co2_tonnes_per_year" | "existing_solar") => parks.reduce((s, p) => s + p[k], 0);
  const top = Math.max(...parks.map((p) => p.untapped_mwp), 0.1);
  const mixTotal = Object.values(d.tariff_mix).reduce((a, b) => a + b, 0) || 1;
  // The busiest step between signing and switch-on is where projects queue up, e.g. waiting for ATAP approval.
  const nowTop = Math.max(...d.projects_at.slice(3, 7).map((s) => s.count), 0);
  const open = (slug: string) => router.push(`/map?park=${encodeURIComponent(slug)}`);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold">{t("dash_title")}</h1>
        <p className="mt-1 text-slate-600">{t("dash_sub")}</p>
      </div>
      <Card className="grid grid-cols-2 gap-6 md:grid-cols-5">
        <Stat value={`${num(sum("untapped_mwp"), 1)} MWp`} label={t("park_untapped")} accent />
        <Stat value={`${rm(sum("saving_rm_per_year") / 1e6, 1)}m`} label={t("dash_saving")} />
        <Stat value={num(sum("co2_tonnes_per_year"))} label={t("dash_co2")} />
        <Stat value={num(d.steps[0].count)} label={t("step_roofs")} />
        {sum("existing_solar") > 0
          ? <Stat value={num(sum("existing_solar"))} label={t("dash_existing")} />
          : <Stat value={num(d.steps[1].count)} label={t("step_reports")} />}
      </Card>

      <div className="grid gap-6 md:grid-cols-[3fr_2fr]">
        <Card className="h-[420px] overflow-hidden p-0!">
          <ParkMap parks={parks} onPick={open} />
        </Card>
        <Card>
          <h2 className="font-semibold">{t("dash_where")}</h2>
          <ol className="mt-3 space-y-4">
            {parks.map((p, i) => (
              <li key={p.slug}>
                <button type="button" onClick={() => open(p.slug)} className="w-full text-left">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{i + 1}. {p.name} <span className="font-normal text-slate-500">· {p.district}</span></span>
                    <span className="tabular-nums font-semibold">{num(p.untapped_mwp, 1)} MWp</span>
                  </div>
                  <div className="mt-1 h-2.5 rounded-full bg-slate-100">
                    <div className="h-2.5 rounded-full bg-amber-500" style={{ width: `${Math.max((p.untapped_mwp / top) * 100, 2)}%` }} />
                  </div>
                  <p className="mt-1 text-xs tabular-nums text-slate-500">
                    {num(p.roofs)} {t("park_roofs")} · {rm(p.saving_rm_per_year / 1e6, 1)}m / yr · {num(p.co2_tonnes_per_year)} t CO₂ · {num(p.reports)} {t("dash_reports")}
                    {p.existing_solar > 0 && ` · ${num(p.existing_solar)} ☀`}
                  </p>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-slate-500">{t("dash_upper")}</p>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">{t("dash_steps")}</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {d.steps.map((s, i) => (
            <Fragment key={s.key}>
              {i > 0 && <span aria-hidden className="text-slate-300">→</span>}
              <div className="min-w-[120px] flex-1 rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
                <p className="text-2xl font-semibold tabular-nums">{num(s.count)}</p>
                <p className="text-xs text-slate-600">{t(STEP[s.key])}</p>
              </div>
            </Fragment>
          ))}
        </div>
        <p className="mt-3 text-sm text-slate-600">
          <b className="tabular-nums">{num(d.pipeline_mwp, 2)}</b> {t("dash_pipeline")} · <b className="tabular-nums">{num(d.signed_mwp, 2)}</b> {t("dash_signed")}
        </p>
        <h3 className="mt-6 text-sm font-semibold">{t("dash_now")}</h3>
        <p className="text-xs text-slate-500">{t("dash_now_help")}</p>
        <ol className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {d.projects_at.map((s, i) => (
            <li key={s.key} className={`rounded-lg px-3 py-2 ring-1 ${i >= 3 && i < 7 && s.count === nowTop && nowTop > 0 ? "bg-amber-50 ring-amber-300" : "bg-white ring-slate-200"}`}>
              <p className="text-lg font-semibold tabular-nums">{num(s.count)}</p>
              <p className="text-[11px] leading-tight text-slate-600">{t(STAGE_LABEL[s.key])}</p>
            </li>
          ))}
        </ol>
        {d.groups.factories > 0 && <p className="mt-4 text-sm text-slate-700">🤝 {fill(t("dash_groups"), { f: fill(t(d.groups.factories === 1 ? "n_factory" : "n_factories"), { n: d.groups.factories }), p: fill(t(d.groups.parks === 1 ? "n_park" : "n_parks"), { n: d.groups.parks }), mwp: num(d.groups.mwp, 2) })}</p>}
        {d.projects_closed > 0 && <p className="mt-2 text-xs text-slate-500">{fill(t("dash_closed"), { n: d.projects_closed })}</p>}
        <p className="mt-1 text-xs text-slate-500">{t("dash_sample")}</p>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">{t("dash_mix")}</h2>
          <div className="space-y-2 text-sm">
            {Object.entries(d.tariff_mix).map(([k, v]) => (
              <div key={k} className="flex justify-between"><span>{TARIFF_LABEL[k] ?? k}</span><span className="tabular-nums text-slate-600">{Math.round((v / mixTotal) * 100)}%</span></div>
            ))}
          </div>
        </Card>
        <Card>
          <h2 className="mb-3 font-semibold">{t("dash_guard")}</h2>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span>Google Solar API today</span>
              <span className="tabular-nums">{d.api_usage.google_solar_today} / {d.api_usage.google_solar_daily_cap}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(d.api_usage.google_solar_today / d.api_usage.google_solar_daily_cap) * 100}%` }} />
            </div>
            <div className="flex items-center justify-between">
              <span>Claude bill reading today</span>
              <span className="tabular-nums">{d.api_usage.claude_today} / {d.api_usage.claude_daily_cap}</span>
            </div>
            <div className="flex gap-2 pt-1">
              <Badge tone={d.api_usage.google_configured ? "green" : "slate"}>Google {d.api_usage.google_configured ? "on" : "off"}</Badge>
              <Badge tone={d.api_usage.claude_configured ? "green" : "slate"}>Claude {d.api_usage.claude_configured ? "on" : "demo"}</Badge>
            </div>
            <p className="text-xs text-slate-500">Hard daily stop below Google&apos;s free allowance; each roof is scanned once and cached.</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
