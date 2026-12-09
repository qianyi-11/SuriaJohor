"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";

import { SCORE_COLORS } from "@/components/SolarMap";
import { MapsLink } from "@/components/MapsLink";
import { Badge, Card, ErrorBox, LinkButton, Spinner, Stat } from "@/components/ui";
import { api, type Building, type Park, type ParkSummary } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const SolarMap = dynamic(() => import("@/components/SolarMap"), { ssr: false });

export default function MapPage() {
  const { t } = useI18n();
  const [parks, setParks] = useState<Park[]>([]);
  const [park, setPark] = useState<Park | null>(null);
  const [summary, setSummary] = useState<ParkSummary | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.parks().then((p) => {
      setParks(p);
      setPark(p.find((x) => x.slug === "senai-airport-city") ?? p[0] ?? null);
    }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!park) return;
    api.parkSummary(park.slug).then(setSummary).catch((e) => setError(e.message));
  }, [park]);

  useEffect(() => {
    if (selected == null) return;
    api.building(selected).then(setBuilding).catch((e) => setError(e.message));
  }, [selected]);

  const choosePark = (slug: string) => {
    setSummary(null); setSelected(null); setBuilding(null);
    setPark(parks.find((p) => p.slug === slug) ?? null);
  };
  const chooseRoof = useCallback((id: number) => { setBuilding(null); setSelected(id); }, []);

  const roof = building?.roof;
  return (
    <div className="grid h-[calc(100vh-57px-49px)] grid-cols-1 md:grid-cols-[380px_1fr]">
      <aside className="space-y-4 overflow-y-auto border-r border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-xl font-semibold">{t("map_title")}</h1>
          <p className="text-sm text-slate-500">{t("map_pick")}</p>
        </div>
        {error && <ErrorBox message={error} />}
        <select
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          value={park?.slug ?? ""}
          onChange={(e) => choosePark(e.target.value)}
        >
          {parks.map((p) => <option key={p.slug} value={p.slug}>{p.name} ({p.district})</option>)}
        </select>

        {summary ? (
          <Card className="grid grid-cols-2 gap-4">
            <Stat value={`${num(summary.untapped_mwp, 1)} MWp`} label={t("park_untapped")} accent />
            <Stat value={num(summary.roofs_assessed)} label={t("park_roofs")} />
            <Stat value={rm(summary.potential_saving_rm_per_year / 1e6, 1) + "m"} label={t("park_saving")} />
            <Stat value={`${num(summary.co2_tonnes_per_year)} t`} label={t("park_co2")} />
          </Card>
        ) : <Spinner label={t("loading")} />}

        <div className="flex flex-wrap gap-3 text-xs text-slate-600">
          {([["high", t("legend_high")], ["medium", t("legend_medium")], ["low", t("legend_low")], ["existing", t("legend_existing")]] as const).map(([k, label]) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm" style={{ background: SCORE_COLORS[k] }} />{label}
            </span>
          ))}
        </div>

        {selected != null && (
          <Card>
            {!building ? <Spinner label={t("loading")} /> : (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{building.name ?? t("roof_unnamed")} <span className="text-slate-400">#{building.id}</span></h2>
                  {roof && <Badge tone={roof.score === "high" ? "green" : roof.score === "medium" ? "amber" : "slate"}>{roof.score}</Badge>}
                </div>
                <MapsLink building={building} className="-mt-3 block" />
                {roof && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <Stat value={`${num(building.footprint_m2)} m²`} label={t("roof_size")} />
                      <Stat value={`${num(roof.max_kwp, 0)} kWp`} label={`${t("roof_capacity")} · ${num(roof.max_panels)} ${t("roof_panels")}`} accent />
                      <Stat value={`${num(roof.max_annual_kwh / 1000, 0)} MWh`} label={t("roof_energy")} />
                      <Stat value={`${num(roof.yield_kwh_per_kwp, 0)}`} label="kWh / kWp / yr (PVGIS)" />
                    </div>
                    <p className="text-xs text-slate-500">{roof.method === "google_solar" ? t("roof_method_g") : t("roof_method_fp")}</p>
                    <LinkButton href={`/report/new?building=${building.id}`} className="w-full">{t("roof_cta")} →</LinkButton>
                    {building.footprint && <LinkButton href={`/design/${building.id}`} variant="ghost" className="w-full">{t("ds_open")}</LinkButton>}
                  </>
                )}
              </div>
            )}
          </Card>
        )}
      </aside>
      <section className="relative min-h-[400px]">
        {park && <SolarMap park={park} selectedId={selected} onSelect={chooseRoof} />}
      </section>
    </div>
  );
}
