// Panel layout and shade for any roof shape. Plain maths: no 3D library and no React.
//
// Two frames, both in metres with the roof centre at (0, 0):
//   site frame  x = east, y = north
//   roof frame  u = along the longest wall, v = across it
// Panels and obstacles are lined up with the building, so they are rectangles in the roof frame.

export type Pt = [number, number];
/** "zone" is an area to keep free. "tree" stands on the ground, so its height is measured from the ground. */
export type ObstacleKind = "tank" | "unit" | "skylight" | "block" | "zone" | "tree";
/** Centre in the site frame; w runs along the longest wall, d across it, h is the height above the roof (trees: above ground). */
export interface Obstacle { kind: ObstacleKind; x: number; y: number; w: number; d: number; h: number }
export interface Panel { id: string; x: number; y: number; shade: number }
export interface LayoutSettings {
  setback_m: number;
  /** Leave a walkway after this many rows; 0 = no walkways. */
  walkway_every: number;
  obstacles: Obstacle[];
  removed: string[];
  /** Panels placed by hand, by their place in the grid ("row:col"). null or missing = fill the roof. */
  placed?: string[] | null;
  /** Stop at this many panels, keeping the sunniest; null = fill the roof (or keep every placed panel). */
  target_panels: number | null;
  panel_watt?: number;
  portrait?: boolean;
  /** Where the panel grid starts, as a share of one panel step along (u) and across (v) the longest wall. */
  shift_u?: number;
  shift_v?: number;
  /** Slope of a two-sided roof with its ridge along the longest wall; 0 = flat. */
  pitch_deg?: number;
  height_m?: number;
  neighbour_height_m?: number;
}
/** `free` are the places in the grid where a panel could go but there is none. */
export interface Layout { angle: number; panels: Panel[]; free: Panel[]; available: number; shadeLoss: number; size: { u: number; v: number }; watt: number }

/** Typical sizes for each rating, in metres. The installer confirms the exact model. */
export const PANEL_TYPES = [
  { watt: 550, long: 2.28, short: 1.13 },
  { watt: 610, long: 2.38, short: 1.13 },
  { watt: 650, long: 2.38, short: 1.3 },
] as const;
export const panelType = (watt?: number) => PANEL_TYPES.find((p) => p.watt === watt) ?? PANEL_TYPES[0];
const GAP = 0.02;
const WALKWAY = 0.6;
const RIDGE_GAP = 0.4;
const OBSTACLE_CLEARANCE = 0.3;
/** Share of yearly sunlight that arrives straight from the sun and can be blocked. Assumed for a cloudy tropical climate. */
export const DIRECT_SHARE = 0.55;
export const DEFAULT_HEIGHT = 9;
export const DEFAULT_NEIGHBOUR_HEIGHT = 7;

export const OBSTACLE_DEFAULTS: Record<ObstacleKind, Omit<Obstacle, "x" | "y">> = {
  tank: { kind: "tank", w: 3, d: 3, h: 2.5 },
  unit: { kind: "unit", w: 4, d: 2.5, h: 1.8 },
  skylight: { kind: "skylight", w: 6, d: 1.2, h: 0 },
  block: { kind: "block", w: 6, d: 5, h: 3 },
  zone: { kind: "zone", w: 8, d: 5, h: 0 },
  tree: { kind: "tree", w: 7, d: 7, h: 13 },
};

/** [lng, lat] ring to metres around its centre. Drops the repeated last point. */
export function toMetres(ring: Pt[], origin?: Pt): Pt[] {
  const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
    ? ring.slice(0, -1) : ring;
  const [lng0, lat0] = origin ?? centre(pts);
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  return pts.map(([lng, lat]) => [(lng - lng0) * kx, (lat - lat0) * 110_574]);
}

export function centre(pts: Pt[]): Pt {
  return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
}

export function wallAngle(poly: Pt[]): number {
  let best = 0, angle = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > best) { best = len; angle = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  });
  return angle;
}

export const rotate = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

export function inside([x, y]: Pt, poly: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The given point if it is on the roof. The middle of an L or U shape can be outside it, so then a point in its widest part. */
export function pointOnRoof(p: Pt, ring: Pt[]): Pt {
  if (ring.length < 3 || inside(p, ring)) return p;
  const ys = ring.map((q) => q[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  let best = p, widest = 0;
  for (let i = 1; i < 20; i++) {
    const y = lo + ((hi - lo) * i) / 20;
    const xs = ring.flatMap((a, n) => {
      const b = ring[(n + 1) % ring.length];
      return a[1] > y !== b[1] > y ? [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])] : [];
    }).sort((a, b) => a - b);
    for (let n = 0; n + 1 < xs.length; n += 2) if (xs[n + 1] - xs[n] > widest) { widest = xs[n + 1] - xs[n]; best = [(xs[n] + xs[n + 1]) / 2, y]; }
  }
  return best;
}

/** Ridge position and half width of a two-sided roof, in the roof frame. */
export function ridgeOf(poly: Pt[], angle: number) {
  const vs = poly.map((p) => rotate(p, -angle)[1]);
  const lo = Math.min(...vs), hi = Math.max(...vs);
  return { mid: (lo + hi) / 2, half: (hi - lo) / 2 };
}

/** How far the roof surface at a point is above the eaves, and which way it tilts (-1, 0 or 1). */
export function roofRise(poly: Pt[], angle: number, pitchDeg = 0) {
  const { mid, half } = ridgeOf(poly, angle);
  const slope = Math.tan((pitchDeg * Math.PI) / 180);
  return (p: Pt) => {
    const v = rotate(p, -angle)[1] - mid;
    return { rise: Math.max(0, slope * (half - Math.abs(v))), side: pitchDeg ? Math.sign(v) : 0 };
  };
}

/** True if the line a-b passes through the rectangle (Liang-Barsky clipping). */
function lineHitsBox(a: Pt, b: Pt, u0: number, v0: number, u1: number, v1: number): boolean {
  let t0 = 0, t1 = 1;
  const du = b[0] - a[0], dv = b[1] - a[1];
  for (const [p, q] of [[-du, a[0] - u0], [du, u1 - a[0]], [-dv, a[1] - v0], [dv, v1 - a[1]]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

function linesCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const side = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export interface Sun { east: number; north: number; up: number }

/** Direction to the sun at a local solar time, or null at night. */
export function sunAt(latDeg: number, month: number, hour: number): Sun | null {
  const rad = Math.PI / 180;
  const day = Math.round(30.4 * month + 21);
  const decl = -23.44 * rad * Math.cos((2 * Math.PI * (day + 10)) / 365);
  const turn = (hour - 12) * 15 * rad;
  const lat = latDeg * rad;
  const up = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(turn);
  if (up < 0.05) return null;
  return { up, east: -Math.cos(decl) * Math.sin(turn), north: Math.cos(lat) * Math.sin(decl) - Math.sin(lat) * Math.cos(decl) * Math.cos(turn) };
}

interface SunUV { du: number; dv: number; up: number }
function yearOfSun(latDeg: number, angle: number): SunUV[] {
  const out: SunUV[] = [];
  for (let m = 0; m < 12; m++) for (let h = 6; h <= 17; h++) {
    const s = sunAt(latDeg, m, h + 0.5);
    if (!s) continue;
    const [du, dv] = rotate([s.east, s.north], -angle);
    out.push({ du, dv, up: s.up });
  }
  return out;
}

interface Box { u: number; v: number; w: number; d: number; h: number }
/** The settings that decide where panels can go. */
export type GridSettings = Pick<LayoutSettings, "setback_m" | "walkway_every" | "obstacles" | "panel_watt" | "pitch_deg">;

/** The rows a roof can have, and where in a row a panel can sit. Everything is in the roof frame. */
function roofGrid(poly: Pt[], s: GridSettings, portrait: boolean) {
  const angle = wallAngle(poly);
  const type = panelType(s.panel_watt);
  const size = portrait ? { u: type.short, v: type.long } : { u: type.long, v: type.short };
  const roof = poly.map((p) => rotate(p, -angle));
  const ridge = ridgeOf(poly, angle).mid;
  const onRoof = s.obstacles.filter((o) => o.kind !== "tree").map((o) => {
    const [u, v] = rotate([o.x, o.y], -angle);
    return { u, v, w: o.w, d: o.d };
  });
  const vs = roof.map((p) => p[1]);
  const uMin = Math.min(...roof.map((p) => p[0])) + s.setback_m;
  const vMin = Math.min(...vs) + s.setback_m, vMax = Math.max(...vs) - s.setback_m;
  const stepU = size.u + GAP, stepV = size.v + GAP;
  const g = Math.max(s.setback_m - 1e-6, 0), c = OBSTACLE_CLEARANCE;

  /** The near side of every row. */
  const rows = (shiftV: number): number[] => {
    const out: number[] = [];
    let v = vMin + shiftV * stepV;
    for (;;) {
      // Panels cannot bend over the ridge, so the next row starts on the other side of it.
      if (s.pitch_deg && v < ridge + RIDGE_GAP && v + size.v > ridge - RIDGE_GAP) v = ridge + RIDGE_GAP;
      if (v + size.v > vMax) return out;
      out.push(v);
      v += stepV + (s.walkway_every > 0 && out.length % s.walkway_every === 0 ? WALKWAY : 0);
    }
  };

  /** Every stretch (from, to), ends not included, where the left side of a panel in this row can be. */
  const spans = (v: number): Pt[] => {
    const lo = v - g, hi = v + size.v + g;
    const taken: Pt[] = [];
    roof.forEach((a, i) => {
      const b = roof[(i + 1) % roof.length];
      if (Math.max(a[1], b[1]) < lo || Math.min(a[1], b[1]) > hi) return;
      // The part of this wall that is beside the row.
      const at = (y: number) => (a[1] === b[1] ? a[0] : a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
      const ends = a[1] === b[1] ? [a[0], b[0]]
        : [at(Math.min(Math.max(a[1], lo), hi)), at(Math.min(Math.max(b[1], lo), hi))];
      taken.push([Math.min(...ends) - size.u - g, Math.max(...ends) + g]);
    });
    for (const b of onRoof) {
      if (v < b.v + b.d / 2 + c && v + size.v > b.v - b.d / 2 - c) taken.push([b.u - b.w / 2 - c - size.u, b.u + b.w / 2 + c]);
    }
    taken.sort((a, b) => a[0] - b[0]);
    const free: Pt[] = [];
    let end = Infinity;
    for (const [from, to] of taken) {
      if (from > end && inside([(end + from + size.u) / 2, v + size.v / 2], roof)) free.push([end, from]);
      end = end === Infinity ? to : Math.max(end, to);
    }
    return free;
  };
  return { angle, type, size, uMin, stepU, rows, spans };
}

const V_STEPS = 40;

/**
 * Find the grid start, and the direction if none is given, that fits the most panels.
 * Along the wall the best start is worked out exactly; across it, 40 starts are tried.
 * The plain corner start is kept unless another one fits more.
 */
export function bestGrid(poly: Pt[], s: GridSettings, direction?: boolean): { portrait: boolean; shift_u: number; shift_v: number; count: number } {
  let best = { portrait: direction ?? false, shift_u: 0, shift_v: 0, count: -1 };
  for (const portrait of direction == null ? [false, true] : [direction]) {
    const { uMin, stepU, rows, spans } = roofGrid(poly, s, portrait);
    for (let i = 0; i < V_STEPS; i++) {
      // A stretch always holds its whole number of steps, plus one more panel if the start falls in
      // the part left over. So the best start is the one that falls in the most left-over parts.
      let always = 0, now = 0;
      const turns: Pt[] = [];
      for (const v of rows(i / V_STEPS)) for (const [a, b] of spans(v)) {
        const steps = (b - a) / stepU, whole = Math.floor(steps);
        const from = (((a - uMin) / stepU) % 1 + 1) % 1, to = from + steps - whole;
        always += whole;
        turns.push([from, 1], [to % 1, -1]);
        if (to >= 1) now++;
      }
      const tryStart = (shift_u: number, extra: number) => {
        if (always + extra > best.count) best = { portrait, shift_u, shift_v: i / V_STEPS, count: always + extra };
      };
      turns.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
      // Going round once: `now` is how many left-over parts cover the current start.
      tryStart(0, now);
      turns.forEach(([at, change], n) => {
        now += change;
        const next = turns[n + 1]?.[0] ?? 1;
        if (next - at > 1e-6) tryStart((at + next) / 2, now);
      });
    }
  }
  return best;
}

/** Fill a roof of any shape with panels, keep clear of edges and obstacles, and work out the shade on each panel. */
export function layoutRoof(poly: Pt[], latDeg: number, s: LayoutSettings, neighbours: Pt[][] = []): Layout {
  const { angle, type, size, uMin, stepU, rows, spans } = roofGrid(poly, s, s.portrait ?? false);
  const height = s.height_m ?? DEFAULT_HEIGHT;
  const tall: Box[] = s.obstacles.map((o) => {
    const [u, v] = rotate([o.x, o.y], -angle);
    return { u, v, w: o.w, d: o.d, h: o.kind === "tree" ? o.h - height : o.h };
  }).filter((b) => b.h > 0.2);
  const suns = yearOfSun(latDeg, angle);
  const total = suns.reduce((t, x) => t + x.up, 0);

  // Nearby buildings only matter if they are taller than this roof. They change slowly across
  // the roof, so their shade is worked out once per 4 m square.
  const over = (s.neighbour_height_m ?? DEFAULT_NEIGHBOUR_HEIGHT) - height;
  const around = over > 0.2 ? neighbours.map((n) => n.map((p) => rotate(p, -angle))) : [];
  const squares = new Map<string, boolean[]>();
  const neighbourShade = (u: number, v: number): boolean[] | null => {
    if (!around.length) return null;
    const cu = Math.round(u / 4) * 4, cv = Math.round(v / 4) * 4, key = `${cu}:${cv}`;
    let hit = squares.get(key);
    if (!hit) {
      const near = around.filter((n) => n.some((p) => Math.hypot(p[0] - cu, p[1] - cv) < over * 20 + 40));
      hit = suns.map((x) => {
        const end: Pt = [cu + (x.du * over) / x.up, cv + (x.dv * over) / x.up];
        return near.some((n) => n.some((p, i) => linesCross([cu, cv], end, p, n[(i + 1) % n.length])));
      });
      squares.set(key, hit);
    }
    return hit;
  };

  /** Share of the year's direct sun a point loses. */
  const blocked = (u: number, v: number): number => {
    const near = tall.filter((b) => Math.hypot(b.u - u, b.v - v) < b.h * 20 + b.w + b.d);
    const behind = neighbourShade(u, v);
    if (!near.length && !behind) return 0;
    let lost = 0;
    suns.forEach((x, i) => {
      // The ray is blocked if it crosses a footprint before it climbs above that height.
      if (behind?.[i] || near.some((b) => lineHitsBox([u, v], [u + (x.du * b.h) / x.up, v + (x.dv * b.h) / x.up],
        b.u - b.w / 2, b.v - b.d / 2, b.u + b.w / 2, b.v + b.d / 2))) lost += x.up;
    });
    return lost / total;
  };

  const removed = new Set(s.removed);
  const found: (Panel & { row: number; col: number })[] = [];
  const start = uMin + (s.shift_u ?? 0) * stepU;
  rows(s.shift_v ?? 0).forEach((v, row) => {
    for (const [from, to] of spans(v)) {
      for (let col = Math.max(0, Math.floor((from - start) / stepU) + 1); start + col * stepU < to; col++) {
        const u = start + col * stepU + size.u / 2, mid = v + size.v / 2;
        const [x, y] = rotate([u, mid], angle);
        found.push({ id: `${row}:${col}`, x, y, row, col, shade: blocked(u, mid) * DIRECT_SHARE });
      }
    }
  });

  const placed = s.placed ? new Set(s.placed) : null;
  let panels = found.filter((p) => (placed ? placed.has(p.id) : !removed.has(p.id)));
  if (s.target_panels != null && s.target_panels < panels.length) {
    // Sunniest first (in 2% steps), then row by row so the array stays in one block.
    panels = [...panels]
      .sort((a, b) => Math.round(a.shade * 50) - Math.round(b.shade * 50) || a.row - b.row || a.col - b.col)
      .slice(0, s.target_panels);
  }
  const used = new Set(panels.map((p) => p.id));
  const plain = ({ id, x, y, shade }: Panel) => ({ id, x, y, shade });
  return {
    angle, available: found.length, size, watt: type.watt,
    panels: panels.map(plain),
    free: found.filter((p) => !used.has(p.id)).map(plain),
    shadeLoss: panels.length ? panels.reduce((t, p) => t + p.shade, 0) / panels.length : 0,
  };
}

export const kwpOf = (panels: number, watt?: number) => (panels * panelType(watt).watt) / 1000;
