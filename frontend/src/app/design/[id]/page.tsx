"use client";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";

import { Button, ErrorBox, Spinner, Stat } from "@/components/ui";
import { api, saveDraft, type Building, type LayoutInput, type Report } from "@/lib/api";
import { MONTHS, num } from "@/lib/format";
import { useI18n, type TKey } from "@/lib/i18n";
import { OBSTACLE_DEFAULTS, inside, kwpOf, layoutRoof, type Obstacle, type ObstacleKind } from "@/lib/roof";
import { useSite } from "@/lib/useSite";

const RoofScene = dynamic(() => import("@/components/RoofScene"), { ssr: false });

type Design = Omit<LayoutInput, "panels" | "shade_loss">;
type Tool = "look" | "panel" | ObstacleKind;
const START: Design = { height_m: 9, setback_m: 1, walkway_every: 10, target_panels: null, obstacles: [], removed: [] };
const KINDS: { kind: ObstacleKind; key: TKey }[] = [
  { kind: "tank", key: "ds_tank" }, { kind: "unit", key: "ds_unit" }, { kind: "skylight", key: "ds_skylight" }, { kind: "block", key: "ds_block" },
];

function NumberField({ label, unit, value, min, max, step, onChange }: {
  label: string; unit: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-slate-600">{label}</span>
      <span className="flex items-center gap-1.5">
        <input type="number" value={value} min={min} max={max} step={step} className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-right"
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))); }} />
        <span className="w-8 text-slate-500">{unit}</span>
      </span>
    </label>
  );
}

function Designer({ building, report }: { building: Building; report: Report | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const site = useSite(building);
  const limit = report?.results.atap_limit ?? null;
  const [design, setDesign] = useState<Design>(() => {
    const old = report?.inputs.layout;
    if (old) return { height_m: old.height_m, setback_m: old.setback_m, walkway_every: old.walkway_every, target_panels: old.target_panels, obstacles: old.obstacles, removed: old.removed };
    return { ...START, target_panels: report?.results.panels ?? null };
  });
  const [past, setPast] = useState<Design[]>([]);
  const [tool, setTool] = useState<Tool>("look");
  const [selected, setSelected] = useState<number | null>(null);
  const [month, setMonth] = useState(2);
  const [hour, setHour] = useState(10);
  const [showShade, setShowShade] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const layout = useMemo(() => (site ? layoutRoof(site.outline, building.lat, design) : null), [site, building.lat, design]);
  if (!site || !layout) return <div className="p-8"><ErrorBox message={t("ds_no_outline")} /></div>;

  const change = (patch: Partial<Design>) => { setPast((p) => [...p.slice(-49), design]); setDesign({ ...design, ...patch }); };
  const undo = () => { const last = past[past.length - 1]; if (last) { setDesign(last); setPast(past.slice(0, -1)); setSelected(null); } };
  const setObstacle = (i: number, patch: Partial<Obstacle>) => change({ obstacles: design.obstacles.map((o, n) => (n === i ? { ...o, ...patch } : o)) });

  const panels = layout.panels.length;
  const kwp = kwpOf(panels);
  const energy = kwp * (building.roof?.yield_kwh_per_kwp ?? 0) * (1 - layout.shadeLoss);
  const tooBig = limit != null && kwp > limit.max_kwp * 1.001;
  const thing = selected != null ? design.obstacles[selected] : null;

  async function finish() {
    const body: LayoutInput = { ...design, panels, shade_loss: Number(layout!.shadeLoss.toFixed(4)) };
    if (!report) { saveDraft(building.id, body); router.push(`/report/new?building=${building.id}`); return; }
    setBusy(true); setError(null);
    try { router.push(`/report/${(await api.redesign(report.public_id, body)).public_id}`); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }

  const toolButton = (id: Tool, label: string) => (
    <button key={id} onClick={() => setTool(tool === id ? "look" : id)} aria-pressed={tool === id}
      className={`rounded-lg px-3 py-2 text-left text-sm ring-1 ${tool === id ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}>{label}</button>
  );

  return (
    <div className="grid grid-cols-1 lg:h-[calc(100vh-57px-45px)] lg:grid-cols-[340px_1fr]">
      <section className="relative order-1 h-[55vh] lg:order-2 lg:h-auto">
        <RoofScene outline={site.outline} neighbours={site.neighbours} lat={building.lat} height={design.height_m} layout={layout}
          obstacles={design.obstacles} selected={selected} month={month} hour={hour} showShade={showShade} label={t("ds_title")}
          mode={tool === "look" ? "look" : tool === "panel" ? "panel" : "place"}
          onSelect={setSelected}
          onPanel={(id) => change({ removed: [...design.removed, id] })}
          onPlace={(x, y) => {
            if (tool === "look" || tool === "panel" || !inside([x, y], site.outline) || design.obstacles.length >= 60) return;
            change({ obstacles: [...design.obstacles, { ...OBSTACLE_DEFAULTS[tool], x, y }] });
            setSelected(design.obstacles.length); setTool("look");
          }}
          onMove={(i, x, y) => setObstacle(i, inside([x, y], site.outline) ? { x, y } : {})} />
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-white/95 px-4 py-2.5 text-sm shadow">
          <label className="flex items-center gap-2"><span className="text-slate-600">{t("ds_month")}</span>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-lg border border-slate-300 px-2 py-1">
              {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
            </select></label>
          <label className="flex min-w-[180px] flex-1 items-center gap-2"><span className="text-slate-600">{t("ds_time")}</span>
            <input type="range" min={7} max={18} step={0.25} value={hour} onChange={(e) => setHour(Number(e.target.value))} className="flex-1 accent-amber-500" />
            <span className="w-12 tabular-nums">{String(Math.floor(hour)).padStart(2, "0")}:{String(Math.round((hour % 1) * 60)).padStart(2, "0")}</span></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={showShade} onChange={(e) => setShowShade(e.target.checked)} className="accent-amber-500" />{t("ds_show_shade")}</label>
        </div>
        {tool !== "look" && <p className="absolute left-3 top-3 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">{tool === "panel" ? t("ds_hint_panel") : t("ds_hint_place")}</p>}
      </section>

      <aside className="order-2 space-y-5 overflow-y-auto border-r border-slate-200 bg-white p-4 lg:order-1">
        <div>
          <h1 className="text-xl font-semibold">{t("ds_title")}</h1>
          <p className="text-sm text-slate-500">{building.name ?? `${t("roof_unnamed")} #${building.id}`}</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Stat value={`${num(kwp, 1)} kWp`} label={`${num(panels)} ${t("roof_panels")}`} accent={!tooBig} />
          <Stat value={`${num(energy / 1000, 0)} MWh`} label={t("roof_energy")} />
          <Stat value={`${num(layout.shadeLoss * 100, 1)}%`} label={t("ds_shade_loss")} />
          <Stat value={num(layout.available)} label={t("ds_fit")} />
        </div>
        {limit && (
          <div className={`rounded-xl p-3 text-sm ring-1 ${tooBig ? "bg-red-50 text-red-800 ring-red-200" : "bg-emerald-50 text-emerald-800 ring-emerald-200"}`}>
            <p>{t("ds_limit")}: <b>{num(limit.max_kwp, 0)} kWp</b>{limit.max_demand_source === "estimated" ? ` (${t("ds_estimated")})` : ""}</p>
            {tooBig && <button className="mt-1 font-semibold underline" onClick={() => change({ target_panels: Math.max(1, Math.floor((limit.max_kwp * 1000) / 550)) })}>{t("ds_fix")}</button>}
          </div>
        )}

        <label className="block text-sm">
          <span className="flex justify-between text-slate-600"><span>{t("ds_count")}</span><span className="tabular-nums">{num(panels)}</span></span>
          <input type="range" min={1} max={Math.max(layout.available, 1)} value={Math.min(design.target_panels ?? layout.available, Math.max(layout.available, 1))}
            onChange={(e) => change({ target_panels: Number(e.target.value) })} className="mt-1 w-full accent-amber-500" />
        </label>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{t("ds_add")}</h2>
          <div className="grid grid-cols-2 gap-2">{KINDS.map((k) => toolButton(k.kind, t(k.key)))}</div>
          {toolButton("panel", t("ds_remove_panel"))}
        </div>

        {thing && selected != null && (
          <div className="space-y-2 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
            <div className="flex items-center justify-between text-sm"><b>{t(KINDS.find((k) => k.kind === thing.kind)!.key)}</b>
              <button className="text-red-700 underline" onClick={() => { change({ obstacles: design.obstacles.filter((_, i) => i !== selected) }); setSelected(null); }}>{t("ds_delete")}</button></div>
            <NumberField label={t("ds_length")} unit="m" value={thing.w} min={0.3} max={100} step={0.1} onChange={(w) => setObstacle(selected, { w })} />
            <NumberField label={t("ds_width")} unit="m" value={thing.d} min={0.3} max={100} step={0.1} onChange={(d) => setObstacle(selected, { d })} />
            <NumberField label={t("ds_height")} unit="m" value={thing.h} min={0} max={30} step={0.1} onChange={(h) => setObstacle(selected, { h })} />
            <p className="text-xs text-slate-600">{t("ds_drag")}</p>
          </div>
        )}

        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{t("ds_rules")}</h2>
          <NumberField label={t("ds_building_height")} unit="m" value={design.height_m} min={2} max={60} step={0.5} onChange={(height_m) => change({ height_m })} />
          <NumberField label={t("ds_setback")} unit="m" value={design.setback_m} min={0} max={10} step={0.1} onChange={(setback_m) => change({ setback_m, removed: [] })} />
          <NumberField label={t("ds_walkway")} unit={t("ds_rows")} value={design.walkway_every} min={0} max={50} step={1} onChange={(walkway_every) => change({ walkway_every: Math.round(walkway_every), removed: [] })} />
        </div>

        {error && <ErrorBox message={error} />}
        <div className="flex gap-2">
          <Button variant="ghost" onClick={undo} disabled={!past.length}>{t("ds_undo")}</Button>
          <Button className="flex-1" onClick={finish} disabled={busy || !panels}>{busy ? t("generating") : report ? t("ds_update") : t("ds_next")}</Button>
        </div>
        <p className="text-xs text-slate-500">{t("ds_note")}</p>
      </aside>
    </div>
  );
}

function Load() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const reportId = useSearchParams().get("report");
  const [data, setData] = useState<{ building: Building; report: Report | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([api.building(Number(id)), reportId ? api.report(reportId) : null])
      .then(([building, report]) => {
        if (!live) return;
        if (report && report.building.id !== building.id) throw new Error("This report is for another roof.");
        setData({ building, report });
      })
      .catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [id, reportId]);
  if (error) return <div className="p-8"><ErrorBox message={error} /></div>;
  if (!data) return <div className="p-8"><Spinner label={t("loading")} /></div>;
  return <Designer key={`${data.building.id}-${reportId}`} {...data} />;
}

export default function DesignPage() {
  return <Suspense fallback={<div className="p-8"><Spinner /></div>}><Load /></Suspense>;
}
