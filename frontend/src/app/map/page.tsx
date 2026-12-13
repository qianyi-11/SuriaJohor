"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { SCORE_COLORS } from "@/components/SolarMap";
import { MapsLink } from "@/components/MapsLink";
import { Badge, Card, ErrorBox, LinkButton, Spinner, Stat } from "@/components/ui";
import type { TKey } from "@/lib/i18n";
import { api, type Building, type Neighbours, type Park, type ParkSummary, type SearchHit } from "@/lib/api";
import { num, rm } from "@/lib/format";
import { fill, useI18n } from "@/lib/i18n";

const SolarMap = dynamic(() => import("@/components/SolarMap"), { ssr: false });

export default function MapPage() {
  const { t } = useI18n();
  const [parks, setParks] = useState<Park[]>([]);
  const [park, setPark] = useState<Park | null>(null);
  const [summary, setSummary] = useState<ParkSummary | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lng: number } | null>(null);
  const [near, setNear] = useState<Neighbours | null>(null);
  // A search typed on the home page, or a park picked on the untapped-solar page, arrives in the link.
  const [startQ, setStartQ] = useState("");

  useEffect(() => {
    api.parks().then((p) => {
      const link = new URLSearchParams(window.location.search);
      setParks(p);
      setPark(p.find((x) => x.slug === link.get("park")) ?? p.find((x) => x.slug === "senai-airport-city") ?? p[0] ?? null);
      setStartQ(link.get("q") ?? "");
    }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!park) return;
    api.parkSummary(park.slug).then(setSummary).catch((e) => setError(e.message));
  }, [park]);

  useEffect(() => {
    if (selected == null) return;
    api.building(selected).then(setBuilding).catch((e) => setError(e.message));
    api.neighbours(selected).then(setNear).catch(() => setNear(null));
  }, [selected]);

  const choosePark = (slug: string) => {
    setSummary(null); setSelected(null); setBuilding(null);
    setPark(parks.find((p) => p.slug === slug) ?? null);
  };
  const chooseRoof = useCallback((id: number) => { setBuilding(null); setNear(null); setSelected(id); }, []);
  /** Show a search result: switch to its park if needed, move the map there and open its roof. */
  const show = (hit: SearchHit) => {
    const to = parks.find((p) => p.slug === hit.park_slug);
    if (!to) return;
    if (to.slug !== park?.slug) { setSummary(null); setPark(to); }
    setBuilding(null); setNear(null);
    setSelected(hit.building_id);
    setFocus({ lat: hit.lat, lng: hit.lng });
  };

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

        <RoofSearch key={startQ} initial={startQ} onPick={show} />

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
                    {near && <NeighboursCard n={near} />}
                  </>
                )}
              </div>
            )}
          </Card>
        )}
      </aside>
      <section className="relative min-h-[400px]">
        {park && <SolarMap park={park} selectedId={selected} onSelect={chooseRoof} focus={focus} />}
      </section>
    </div>
  );
}

const KIND: Record<SearchHit["kind"], TKey> = { park: "search_kind_park", roof: "search_kind_roof", place: "search_kind_place", point: "search_kind_point" };

/** Search by company name, road or place, coordinates, or a link copied from Google Maps. */
function RoofSearch({ initial, onPick }: { initial: string; onPick: (hit: SearchHit) => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState(initial);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search(text: string) {
    if (text.length < 2 || busy) return;
    setBusy(true); setError(null);
    try {
      const found = await api.search(text);
      setHits(found);
      // A link or coordinates give one exact place: go straight there.
      if (found.length === 1 && found[0].kind === "point" && found[0].building_id != null) onPick(found[0]);
    } catch (err) { setError((err as Error).message); setHits(null); }
    finally { setBusy(false); }
  }
  const run = (e: FormEvent) => { e.preventDefault(); void search(q.trim()); };
  // Run a search that came in the link once, when the box first appears.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || initial.trim().length < 2) return;
    started.current = true;
    void search(initial.trim());
  });

  return (
    <div className="space-y-2">
      <form onSubmit={run} className="flex gap-2" role="search">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_ph")} aria-label={t("search_ph")}
          className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
        <button type="submit" disabled={busy || q.trim().length < 2}
          className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? "…" : t("search_go")}</button>
      </form>
      <p className="text-xs text-slate-500">{t("search_help")}</p>
      {error && <ErrorBox message={error} />}
      {hits && (hits.length === 0 ? <p className="text-sm text-slate-600">{t("search_none")}</p> : (
        <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl ring-1 ring-slate-200">
          {hits.map((h, i) => {
            const usable = h.park_slug != null;
            const note = !usable ? t("search_outside") : h.kind === "park" ? null : h.building_id == null ? t("search_no_roof") : h.kind === "roof" ? null : h.building_name ?? t("roof_unnamed");
            return (
              <li key={`${h.kind}-${i}`}>
                <button type="button" disabled={!usable} onClick={() => onPick(h)}
                  className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">
                  <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] uppercase text-slate-600">{t(KIND[h.kind])}</span>
                  <span className="font-medium">{h.label}</span>
                  {note && <span className="mt-0.5 block text-xs text-slate-500">{note}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}

/** How this roof ranks in its park, and the factory roofs around it. */
function NeighboursCard({ n }: { n: Neighbours }) {
  const { t } = useI18n();
  return (
    <div className="rounded-xl bg-sky-50 p-3 text-sm text-slate-700 ring-1 ring-sky-200">
      <h3 className="font-semibold text-slate-900">{t("nb_title")}</h3>
      {n.rank != null && n.top_percent != null && (
        <p className="mt-1">{fill(t("nb_rank"), { rank: n.rank, n: n.park_roofs, top: n.top_percent })}</p>
      )}
      {n.near_roofs > 0 && (
        <p className="mt-1">{fill(t("nb_near"), { km: n.reach_km, n: n.near_roofs, mwp: num(n.near_untapped_mwp, 1), rm: n.near_saving_rm_per_year >= 1e6 ? `${rm(n.near_saving_rm_per_year / 1e6, 1)}m` : rm(n.near_saving_rm_per_year) })}</p>
      )}
      {n.near_with_solar > 0 && <p className="mt-1">☀ {fill(t("nb_solar"), { n: n.near_with_solar })}</p>}
      {n.near_with_report > 0 && <p className="mt-1">{fill(t("nb_reported"), { n: n.near_with_report })}</p>}
      {(n.group_members ?? 0) > 0 && <p className="mt-2 font-medium text-amber-900">{fill(t("nb_joined"), { n: fill(t(n.group_members === 1 ? "n_factory" : "n_factories"), { n: n.group_members ?? 0 }), mwp: num(n.group_mwp ?? 0, 2) })}</p>}
      {n.near_roofs > 0 && <p className="mt-2 text-xs text-slate-600">{t("nb_group")}</p>}
    </div>
  );
}
