"use client";
// Carbon numbers a factory can lift straight into its ESG or sustainability report.
import { Card } from "@/components/ui";
import { num } from "@/lib/format";
import { fill, useI18n } from "@/lib/i18n";

export function EsgCard({ solarKwh, solarSharePct, co2PerYear, efKgPerKwh, degradation, years }: {
  solarKwh: number; solarSharePct: number; co2PerYear: number; efKgPerKwh: number; degradation: number; years: number;
}) {
  const { t } = useI18n();
  // Panels give a little less each year, so the lifetime total is not just year 1 × 25.
  let lifetimeKwh = 0;
  for (let y = 0; y < years; y++) lifetimeKwh += solarKwh * (1 - degradation) ** y;
  const co2Lifetime = (lifetimeKwh * efKgPerKwh) / 1000;

  const tiles: [string, string][] = [
    [num(co2PerYear, 1), t("esg_co2_year")],
    [num(co2Lifetime, 0), fill(t("esg_co2_life"), { n: years })],
    [num(solarKwh / 1000, 0), t("esg_mwh")],
    [`${num(solarSharePct, 0)}%`, t("esg_share")],
  ];
  return (
    <Card>
      <h2 className="font-semibold">{t("esg_title")}</h2>
      <p className="mt-1 text-sm text-slate-600">{t("esg_intro")}</p>
      <dl className="mt-4 grid grid-cols-2 gap-y-4 border-t border-slate-100 pt-4 md:grid-cols-4 md:divide-x md:divide-slate-200">
        {tiles.map(([value, label]) => (
          <div key={label} className="flex flex-col-reverse justify-end pr-4 md:px-5 md:first:pl-0">
            <dt className="mt-0.5 text-sm text-slate-500">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-500">{fill(t("esg_note"), { ef: num(efKgPerKwh, 3), deg: num(degradation * 100, 1) })}</p>
    </Card>
  );
}
