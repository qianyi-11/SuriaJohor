"use client";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";

import { MapsLink } from "@/components/MapsLink";
import type { SceneHandle, ViewName } from "@/components/RoofScene";
import { Button, ErrorBox, Spinner, Stat } from "@/components/ui";
import { api, saveDraft, type Building, type LayoutInput, type Report } from "@/lib/api";
import { MONTHS, num } from "@/lib/format";
import NotFound from "@/app/not-found";
import { useI18n, type TKey } from "@/lib/i18n";
import { DEFAULT_HEIGHT, DEFAULT_NEIGHBOUR_HEIGHT, OBSTACLE_DEFAULTS, PANEL_TYPES, bestGrid, inside, kwpOf, layoutRoof, rotate, type Obstacle, type ObstacleKind, type Pt } from "@/lib/roof";
import { useSite } from "@/lib/useSite";
import { useTouch } from "@/lib/useTouch";

const RoofScene = dynamic(() => import("@/components/RoofScene"), { ssr: false });

type Design = Required<Omit<LayoutInput, "panels" | "shade_loss">>;
type Tool = "look" | "panel" | "add" | "area" | "measure" | ObstacleKind;
const START: Design = {
  height_m: DEFAULT_HEIGHT, setback_m: 1, walkway_every: 10, target_panels: null, obstacles: [], removed: [], placed: null,
  panel_watt: 550, portrait: false, pitch_deg: 0, neighbour_height_m: DEFAULT_NEIGHBOUR_HEIGHT,
  direction: "best", shift_u: 0, shift_v: 0,
};
const KINDS: { kind: ObstacleKind; key: TKey }[] = [
  { kind: "tank", key: "ds_tank" }, { kind: "unit", key: "ds_unit" }, { kind: "skylight", key: "ds_skylight" },
  { kind: "block", key: "ds_block" }, { kind: "zone", key: "ds_zone" }, { kind: "tree", key: "ds_tree" },
];
const VIEWS: { id: ViewName; key: TKey }[] = [{ id: "3d", key: "ds_view_3d" }, { id: "top", key: "ds_view_top" }, { id: "front", key: "ds_view_front" }];
const MAX_THINGS = 60;

/** A design with undo and redo. Quick repeats of one setting (a dragged slider) count as one step. */
function useHistory(first: () => Design) {
  const [h, setH] = useState(() => ({ now: first(), past: [] as Design[], future: [] as Design[], key: "", at: 0 }));
  return {
    design: h.now, canUndo: h.past.length > 0, canRedo: h.future.length > 0,
    change: (patch: Partial<Design>, key = "") => {
      const at = Date.now();
      setH((s) => {
        const same = key !== "" && key === s.key && at - s.at < 800;
        return { now: { ...s.now, ...patch }, past: same ? s.past : [...s.past.slice(-49), s.now], future: [], key, at };
      });
    },
    /** Draw the same design again, for example after something was dropped where it can't go. */
    refresh: () => setH((s) => ({ ...s, now: { ...s.now, obstacles: [...s.now.obstacles] } })),
    undo: () => setH((s) => (s.past.length ? { now: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.now, ...s.future], key: "", at: 0 } : s)),
    redo: () => setH((s) => (s.future.length ? { now: s.future[0], past: [...s.past, s.now], future: s.future.slice(1), key: "", at: 0 } : s)),
  };
}

/** The view as a picture, with the size of the system and the map credit written on it. */
async function savePicture(data: string, title: string, name: string) {
  const img = new Image();
  img.src = data;
  await img.decode();
  const c = document.createElement("canvas");
  const bar = Math.max(36, Math.round(img.width * 0.035));
  c.width = img.width; c.height = img.height + bar;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  g.fillStyle = "#0f172a"; g.fillRect(0, img.height, c.width, bar);
  g.fillStyle = "#fff"; g.textBaseline = "middle"; g.font = `600 ${bar * 0.4}px system-ui, sans-serif`;
  g.fillText(title, bar * 0.4, img.height + bar / 2, c.width * 0.55);
  g.font = `${bar * 0.3}px system-ui, sans-serif`; g.textAlign = "right";
  g.fillText("SuriaJohor · © OpenStreetMap contributors", c.width - bar * 0.4, img.height + bar / 2, c.width * 0.38);
  const a = document.createElement("a");
  a.href = c.toDataURL("image/png"); a.download = name; a.click();
}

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
  const touch = useTouch();
  const router = useRouter();
  const site = useSite(building);
  const limit = report?.results.atap_limit ?? null;
  const { design, canUndo, canRedo, change, refresh, undo, redo } = useHistory(() => {
    const old = report?.inputs.layout;
    // Designs saved before the best-fit search keep the layout they were saved with.
    return old ? { ...START, direction: null, ...old } : { ...START, target_panels: report?.results.panels ?? null };
  });
  const [tool, setTool] = useState<Tool>("look");
  const [picked, setSelected] = useState<number | null>(null);
  const [measure, setMeasure] = useState<Pt[]>([]);
  const [month, setMonth] = useState(2);
  const [hour, setHour] = useState(10);
  const [playing, setPlaying] = useState(false);
  const [showShade, setShowShade] = useState(false);
  const [showSizes, setShowSizes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scene = useRef<SceneHandle | null>(null);

  // Removed and placed panels are known by their place in the grid, so the grid stays still while there are any.
  const { setback_m, walkway_every, obstacles, panel_watt, pitch_deg, direction, portrait, shift_u, shift_v } = design;
  const manual = design.placed != null;
  const fixed = direction == null || design.removed.length > 0 || manual;
  const grid = useMemo(() => {
    if (!site || fixed) return { portrait, shift_u, shift_v };
    const best = bestGrid(site.outline, { setback_m, walkway_every, obstacles, panel_watt, pitch_deg }, direction === "best" ? undefined : direction === "short");
    return { portrait: best.portrait, shift_u: best.shift_u, shift_v: best.shift_v };
  }, [site, fixed, portrait, shift_u, shift_v, setback_m, walkway_every, obstacles, panel_watt, pitch_deg, direction]);
  const layout = useMemo(() => (site ? layoutRoof(site.outline, building.lat, { ...design, ...grid }, site.neighbours) : null), [site, building.lat, design, grid]);
  // Undo can take away the thing that was selected.
  const selected = picked != null && picked < design.obstacles.length ? picked : null;
  const thing = selected != null ? design.obstacles[selected] : null;

  /** Trees stand beside the building; everything else stands on the roof. */
  const allowed = (kind: ObstacleKind, p: Pt) => site != null && inside(p, site.outline) === (kind !== "tree");
  const setThing = (i: number, patch: Partial<Obstacle>, key = "") =>
    change({ obstacles: design.obstacles.map((o, n) => (n === i ? { ...o, ...patch } : o)) }, key && `${key}${i}`);
  const moveThing = (i: number, x: number, y: number, key = "") => {
    if (allowed(design.obstacles[i].kind, [x, y])) setThing(i, { x, y }, key); else refresh();
  };
  const removeThing = (i: number) => { change({ obstacles: design.obstacles.filter((_, n) => n !== i) }); setSelected(null); };
  const addThing = (o: Obstacle) => {
    if (design.obstacles.length >= MAX_THINGS || !allowed(o.kind, [o.x, o.y])) return;
    change({ obstacles: [...design.obstacles, o] });
    setSelected(design.obstacles.length);
  };
  const copyThing = (o: Obstacle) => {
    if (!layout) return;
    for (const [du, dv] of [[o.w + 1, 0], [-o.w - 1, 0], [0, o.d + 1], [0, -o.d - 1]] as Pt[]) {
      const [x, y] = rotate([du, dv], layout.angle);
      if (allowed(o.kind, [o.x + x, o.y + y])) { addThing({ ...o, x: o.x + x, y: o.y + y }); return; }
    }
  };
  // Changing panels by hand starts from the panels on the roof now, and keeps exactly what the user leaves there.
  const shown = () => (layout?.panels ?? []).map((p) => p.id);
  const placePanels = (placed: string[]) => change({ ...grid, placed, removed: [], target_panels: null });
  const removePanels = (ids: string[]) => { const gone = new Set(ids); placePanels(shown().filter((id) => !gone.has(id))); };
  const addPanels = (ids: string[]) => placePanels([...new Set([...shown(), ...ids])]);
  const clearPanels = () => { placePanels([]); setTool("add"); setMeasure([]); setSelected(null); };
  const autoPanels = () => change({ placed: null, removed: [], target_panels: null });
  /** Settings that move the grid start the roof again, because placed panels are known by their place in it. */
  const regrid = { removed: [], placed: null };
  const restorePanels = () => change({ removed: [], target_panels: design.target_panels == null ? null : design.target_panels + design.removed.length });
  const pickTool = (id: Tool) => { setTool(tool === id ? "look" : id); setMeasure([]); setSelected(null); };

  const onKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    const typing = el.matches?.("input:not([type=checkbox]), select, textarea");
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
      if (typing && !el.matches("[type=range]")) return;
      e.preventDefault();
      if (key === "y" || e.shiftKey) redo(); else undo();
      return;
    }
    if (key === "escape") { setTool("look"); setMeasure([]); setSelected(null); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || selected == null || !thing || !layout) return;
    if (key === "delete" || key === "backspace") { e.preventDefault(); removeThing(selected); return; }
    const step = ({ arrowright: [0.5, 0], arrowleft: [-0.5, 0], arrowup: [0, 0.5], arrowdown: [0, -0.5] } as Record<string, Pt>)[key];
    if (!step) return;
    e.preventDefault();
    const [x, y] = rotate(step, layout.angle);
    moveThing(selected, thing.x + x, thing.y + y, "arrow");
  };
  const keys = useRef(onKey);
  useEffect(() => { keys.current = onKey; });
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setHour((h) => (h >= 18 ? 7 : h + 0.25)), 160);
    return () => clearInterval(id);
  }, [playing]);

  if (!site || !layout) return <div className="p-8"><ErrorBox message={t("ds_no_outline")} /></div>;

  const panels = layout.panels.length;
  const kwp = kwpOf(panels, design.panel_watt);
  const energy = kwp * (building.roof?.yield_kwh_per_kwp ?? 0) * (1 - layout.shadeLoss);
  const tooBig = limit != null && kwp > limit.max_kwp * 1.001;
  const roofName = building.name ?? `${t("roof_unnamed")} #${building.id}`;
  const name = report?.inputs.company ? `${report.inputs.company} · ${roofName}` : roofName;

  async function finish() {
    const body: LayoutInput = { ...design, ...grid, panels, shade_loss: Number(layout!.shadeLoss.toFixed(4)) };
    if (!report) { saveDraft(building.id, body); router.push(`/report/new?building=${building.id}`); return; }
    setBusy(true); setError(null);
    try { router.push(`/report/${(await api.redesign(report.public_id, body)).public_id}`); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }

  const toolButton = (id: Tool, label: string) => (
    <button key={id} onClick={() => pickTool(id)} aria-pressed={tool === id}
      className={`rounded-lg px-3 py-2 text-left text-sm ring-1 ${tool === id ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}>{label}</button>
  );
  const viewButton = "rounded-lg px-2.5 py-1.5 text-sm hover:bg-slate-100 aria-pressed:bg-slate-900 aria-pressed:text-white";
  const select = "rounded-lg border border-slate-300 px-2 py-1.5";
  const HINTS: Partial<Record<Tool, TKey>> = { panel: "ds_hint_panel", add: "ds_hint_add", area: "ds_hint_area", measure: "ds_hint_measure", tree: "ds_hint_ground" };
  const hint = tool === "look" ? (touch ? "ds_hint_look_touch" : "ds_hint_look") : HINTS[tool] ?? "ds_hint_place";

  return (
    <div className="grid grid-cols-1 lg:h-[calc(100vh-57px-49px)] lg:grid-cols-[340px_1fr]">
      <section className="relative order-1 h-[65vh] lg:order-2 lg:h-auto">
        <RoofScene outline={site.outline} origin={site.origin} neighbours={site.neighbours} neighbourHeight={design.neighbour_height_m} lat={building.lat}
          height={design.height_m} pitch={design.pitch_deg} portrait={grid.portrait} layout={layout}
          obstacles={design.obstacles} selected={selected} month={month} hour={hour} showShade={showShade} showSizes={showSizes} measure={measure}
          handle={scene} label={t("ds_title")} showHint={false}
          mode={tool === "look" || tool === "panel" || tool === "add" || tool === "area" || tool === "measure" ? tool : "place"} onGround={tool === "tree"}
          onSelect={setSelected}
          onPanels={removePanels}
          onAdd={addPanels}
          onMeasure={(p) => setMeasure((m) => (m.length === 1 ? [m[0], p] : [p]))}
          onPlace={(x, y) => {
            if (tool === "look" || tool === "panel" || tool === "add" || tool === "area" || tool === "measure" || !allowed(tool, [x, y])) return;
            addThing({ ...OBSTACLE_DEFAULTS[tool], x, y }); setTool("look");
          }}
          onMove={(i, x, y) => moveThing(i, x, y)} />
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-col gap-2">
          <div className="pointer-events-auto flex flex-wrap gap-1 self-end rounded-xl bg-white/95 p-1 shadow">
            {VIEWS.map((v) => <button key={v.id} className={viewButton} onClick={() => scene.current?.view(v.id)}>{t(v.key)}</button>)}
            <button className={viewButton} aria-pressed={showSizes} onClick={() => setShowSizes(!showSizes)}>{t("ds_sizes")}</button>
            <button className={viewButton} onClick={() => {
              const data = scene.current?.picture();
              if (data) savePicture(data, `${name} · ${num(kwp, 1)} kWp · ${num(panels)} ${t("roof_panels")}`, `suriajohor-roof-${building.id}.png`).catch((e) => setError((e as Error).message));
            }}>{t("ds_picture")}</button>
          </div>
          <p className={`self-start rounded-lg px-3 py-2 text-sm text-white ${tool === "look" ? "bg-slate-900/70" : "bg-slate-900"}`}>{t(hint)}</p>
        </div>
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-white/95 px-4 py-2.5 text-sm shadow">
          <label className="flex items-center gap-2"><span className="text-slate-600">{t("ds_month")}</span>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="rounded-lg border border-slate-300 px-2 py-1">
              {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
            </select></label>
          <button className="rounded-lg px-2.5 py-1 ring-1 ring-slate-300 hover:bg-slate-50" onClick={() => setPlaying(!playing)}>{t(playing ? "ds_stop" : "ds_play")}</button>
          <label className="flex min-w-[180px] flex-1 items-center gap-2"><span className="text-slate-600">{t("ds_time")}</span>
            <input type="range" min={7} max={18} step={0.25} value={hour} onChange={(e) => { setPlaying(false); setHour(Number(e.target.value)); }} className="min-w-0 flex-1 accent-amber-500" />
            <span className="w-12 tabular-nums">{String(Math.floor(hour)).padStart(2, "0")}:{String(Math.round((hour % 1) * 60)).padStart(2, "0")}</span></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={showShade} onChange={(e) => setShowShade(e.target.checked)} className="accent-amber-500" />{t("ds_show_shade")}</label>
        </div>
      </section>

      <aside className="order-2 space-y-5 overflow-y-auto border-r border-slate-200 bg-white p-4 lg:order-1">
        <div>
          <h1 className="text-xl font-semibold">{t("ds_title")}</h1>
          <p className="text-sm text-slate-500">{name}</p>
          <MapsLink building={building} />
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
            {tooBig && <button className="mt-1 font-semibold underline" onClick={() => change({ target_panels: Math.max(1, Math.floor((limit.max_kwp * 1000) / design.panel_watt)) })}>{t("ds_fix")}</button>}
          </div>
        )}

        {thing && selected != null && (
          <div className="space-y-2 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
            <b className="text-sm">{t(KINDS.find((k) => k.kind === thing.kind)!.key)}</b>
            <NumberField label={t("ds_length")} unit="m" value={thing.w} min={0.3} max={100} step={0.1} onChange={(w) => setThing(selected, { w }, "w")} />
            <NumberField label={t("ds_width")} unit="m" value={thing.d} min={0.3} max={100} step={0.1} onChange={(d) => setThing(selected, { d }, "d")} />
            {thing.kind !== "zone" && <NumberField label={t("ds_height")} unit="m" value={thing.h} min={0} max={40} step={0.1} onChange={(h) => setThing(selected, { h }, "h")} />}
            <div className="flex gap-4 text-sm">
              <button className="underline" onClick={() => copyThing(thing)}>{t("ds_copy")}</button>
              <button className="underline" onClick={() => setThing(selected, { w: thing.d, d: thing.w })}>{t("ds_turn")}</button>
              <button className="ml-auto text-red-700 underline" onClick={() => removeThing(selected)}>{t("ds_delete")}</button>
            </div>
            <p className="text-xs text-slate-600">{t(thing.kind === "tree" ? "ds_drag_tree" : "ds_drag")}</p>
          </div>
        )}

        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{t("ds_panel_type")}</h2>
          {manual ? (
            <div className="space-y-1 rounded-xl bg-blue-50 p-3 text-sm text-blue-900 ring-1 ring-blue-200">
              <p><b>{num(panels)}</b> / {num(layout.available)} {t("roof_panels")}</p>
              <p className="text-xs">{t("ds_manual")}</p>
              <button className="font-semibold underline" onClick={autoPanels}>{t("ds_auto")}</button>
            </div>
          ) : (
            <label className="block text-sm">
              <span className="flex justify-between text-slate-600"><span>{t("ds_count")}</span><span className="tabular-nums">{num(panels)}</span></span>
              <input type="range" min={1} max={Math.max(layout.available, 1)} value={Math.min(design.target_panels ?? layout.available, Math.max(layout.available, 1))}
                onChange={(e) => change({ target_panels: Number(e.target.value) }, "count")} className="mt-1 w-full accent-amber-500" />
            </label>
          )}
          <label className="flex items-center justify-between gap-3 text-sm"><span className="text-slate-600">{t("ds_panel_size")}</span>
            <select className={select} value={design.panel_watt} onChange={(e) => change({ panel_watt: Number(e.target.value), ...regrid })}>
              {PANEL_TYPES.map((p) => <option key={p.watt} value={p.watt}>{p.watt} W · {p.long} × {p.short} m</option>)}
            </select></label>
          <label className="flex items-center justify-between gap-3 text-sm"><span className="text-slate-600">{t("ds_direction")}</span>
            <select className={select} value={direction ?? (portrait ? "short" : "long")} onChange={(e) => change({ direction: e.target.value as Design["direction"], ...regrid })}>
              <option value="best">{t("ds_best")}</option><option value="long">{t("ds_landscape")}</option><option value="short">{t("ds_portrait")}</option>
            </select></label>
          <div className="grid grid-cols-2 gap-2">
            {toolButton("add", t("ds_add_panel"))}{toolButton("panel", t("ds_remove_panel"))}
            {toolButton("area", t("ds_area"))}{toolButton("measure", t("ds_measure"))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {panels > 0 && <button className="underline" onClick={clearPanels}>{t("ds_clear")}</button>}
            {design.removed.length > 0 && <button className="underline" onClick={restorePanels}>{t("ds_restore")} ({num(design.removed.length)})</button>}
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{t("ds_add")}</h2>
          <div className="grid grid-cols-2 gap-2">{KINDS.map((k) => toolButton(k.kind, t(k.key)))}</div>
        </div>

        <div className="space-y-2">
          <h2 className="text-sm font-semibold">{t("ds_rules")}</h2>
          <NumberField label={t("ds_building_height")} unit="m" value={design.height_m} min={2} max={60} step={0.5} onChange={(height_m) => change({ height_m }, "height")} />
          <NumberField label={t("ds_slope")} unit="°" value={design.pitch_deg} min={0} max={15} step={1} onChange={(pitch_deg) => change({ pitch_deg, ...regrid }, "slope")} />
          <NumberField label={t("ds_near_height")} unit="m" value={design.neighbour_height_m} min={2} max={100} step={0.5} onChange={(neighbour_height_m) => change({ neighbour_height_m }, "near")} />
          <NumberField label={t("ds_setback")} unit="m" value={design.setback_m} min={0} max={10} step={0.1} onChange={(setback_m) => change({ setback_m, ...regrid }, "setback")} />
          <NumberField label={t("ds_walkway")} unit={t("ds_rows")} value={design.walkway_every} min={0} max={50} step={1} onChange={(walkway_every) => change({ walkway_every: Math.round(walkway_every), ...regrid }, "walkway")} />
        </div>

        {error && <ErrorBox message={error} />}
        <div className="flex gap-2">
          <Button variant="ghost" className="px-3!" onClick={undo} disabled={!canUndo}>{t("ds_undo")}</Button>
          <Button variant="ghost" className="px-3!" onClick={redo} disabled={!canRedo}>{t("ds_redo")}</Button>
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
  if (!/^\d+$/.test(id)) return <NotFound />;
  if (error) return <div className="p-8"><ErrorBox message={error} /></div>;
  if (!data) return <div className="p-8"><Spinner label={t("loading")} /></div>;
  return <Designer key={`${data.building.id}-${reportId}`} {...data} />;
}

export default function DesignPage() {
  return <Suspense fallback={<div className="p-8"><Spinner /></div>}><Load /></Suspense>;
}
