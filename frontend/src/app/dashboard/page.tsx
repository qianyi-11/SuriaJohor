"use client";
import { useEffect, useState } from "react";

import { Badge, Card, ErrorBox, Spinner, Stat } from "@/components/ui";
import { api, type Dashboard } from "@/lib/api";
import { num } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const TARIFF_LABEL: Record<string, string> = { LV_GENERAL: "LV General", LV_TOU: "LV Time-of-Use", MV_GENERAL: "MV General" };

export default function DashboardPage() {
  const { t } = useI18n();
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.dashboard().then(setD).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="p-8"><ErrorBox message={error} /></div>;
  if (!d) return <div className="p-8"><Spinner label={t("loading")} /></div>;
  const top = Math.max(...d.funnel.map((f) => f.count), 1);
  const untapped = d.parks.reduce((s, p) => s + p.untapped_mwp, 0);
  const mixTotal = Object.values(d.tariff_mix).reduce((a, b) => a + b, 0) || 1;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
      <h1 className="text-2xl font-semibold">{t("dash_title")}</h1>
      <Card className="grid grid-cols-2 gap-6 md:grid-cols-4">
        <Stat value={`${num(untapped, 1)} MWp`} label={t("stat_mwp")} accent />
        <Stat value={num(d.funnel[0].count)} label={t("stat_roofs")} />
        <Stat value={`${num(d.pipeline_mwp, 2)} MWp`} label={t("stat_pipeline")} />
        <Stat value={`${num(d.won_mwp, 2)} MWp`} label="won projects" />
      </Card>

      <div className="grid gap-6 md:grid-cols-[2fr_1fr]">
        <Card>
          <h2 className="mb-4 font-semibold">{t("dash_funnel")}</h2>
          <div className="space-y-3">
            {d.funnel.map((f, i) => {
              const prev = i > 0 ? d.funnel[i - 1].count : null;
              const conv = prev ? Math.round((f.count / prev) * 100) : null;
              return (
                <div key={f.stage}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{f.stage}</span>
                    <span className="tabular-nums text-slate-600">{num(f.count)}{conv != null && <span className="ml-2 text-slate-400">({conv}% of previous)</span>}</span>
                  </div>
                  <div className="h-3 rounded-full bg-slate-100">
                    <div className="h-3 rounded-full bg-amber-500" style={{ width: `${Math.max((f.count / top) * 100, 1.5)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
        <div className="space-y-6">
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

      <Card>
        <h2 className="mb-3 font-semibold">{t("dash_parks")}</h2>
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr><th className="py-2">Park</th><th>District</th><th className="text-right">Roofs</th><th className="text-right">Untapped MWp</th><th className="text-right">Reports</th><th className="text-right">Report rate</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {[...d.parks].sort((a, b) => b.untapped_mwp - a.untapped_mwp).map((p) => (
              <tr key={p.slug}>
                <td className="py-2 font-medium">{p.name}</td>
                <td>{p.district}</td>
                <td className="text-right tabular-nums">{num(p.roofs)}</td>
                <td className="text-right tabular-nums">{num(p.untapped_mwp, 1)}</td>
                <td className="text-right tabular-nums">{num(p.reports)}</td>
                <td className="text-right tabular-nums">{p.roofs ? `${((p.reports / p.roofs) * 100).toFixed(1)}%` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-500">Includes sample demo activity until real users sign up.</p>
      </Card>
    </div>
  );
}
