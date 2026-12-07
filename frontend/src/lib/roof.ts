// Panel layout and shade for any roof shape. Plain maths: no 3D library and no React.
//
// Two frames, both in metres with the roof centre at (0, 0):
//   site frame  x = east, y = north
//   roof frame  u = along the longest wall, v = across it
// Panels and obstacles are lined up with the building, so they are rectangles in the roof frame.

export type Pt = [number, number];
export type ObstacleKind = "tank" | "unit" | "skylight" | "block";
/** Centre in the site frame; w runs along the longest wall, d across it, h is the height above the roof. */
export interface Obstacle { kind: ObstacleKind; x: number; y: number; w: number; d: number; h: number }
export interface Panel { id: string; x: number; y: number; shade: number }
export interface LayoutSettings {
  setback_m: number;
  /** Leave a walkway after this many rows; 0 = no walkways. */
  walkway_every: number;
  obstacles: Obstacle[];
  removed: string[];
  /** Stop at this many panels, keeping the sunniest; null = fill the roof. */
  target_panels: number | null;
}
export interface Layout { angle: number; panels: Panel[]; available: number; shadeLoss: number }

export const PANEL_U = 2.28;
export const PANEL_V = 1.13;
export const PANEL_WATT = 550;
const GAP = 0.02;
const WALKWAY = 0.6;
const OBSTACLE_CLEARANCE = 0.3;
/** Share of yearly sunlight that arrives straight from the sun and can be blocked. Assumed for a cloudy tropical climate. */
export const DIRECT_SHARE = 0.55;

export const OBSTACLE_DEFAULTS: Record<ObstacleKind, Omit<Obstacle, "x" | "y">> = {
  tank: { kind: "tank", w: 3, d: 3, h: 2.5 },
  unit: { kind: "unit", w: 4, d: 2.5, h: 1.8 },
  skylight: { kind: "skylight", w: 6, d: 1.2, h: 0 },
  block: { kind: "block", w: 6, d: 5, h: 3 },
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

const rotate = ([x, y]: Pt, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

export function inside([x, y]: Pt, poly: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** True if a wall passes through the rectangle (Liang-Barsky clipping). */
function wallCrosses(a: Pt, b: Pt, u0: number, v0: number, u1: number, v1: number): boolean {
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

function yearOfSun(latDeg: number, angle: number) {
  const out: { du: number; dv: number; up: number }[] = [];
  for (let m = 0; m < 12; m++) for (let h = 7; h <= 17; h++) {
    const s = sunAt(latDeg, m, h + 0.5);
    if (!s) continue;
    const [du, dv] = rotate([s.east, s.north], -angle);
    out.push({ du, dv, up: s.up });
  }
  return out;
}

interface Box { u: number; v: number; w: number; d: number; h: number }

/** Share of the year's direct sun a point loses to the boxes around it. */
function blockedShare(u: number, v: number, boxes: Box[], suns: ReturnType<typeof yearOfSun>): number {
  const near = boxes.filter((b) => Math.hypot(b.u - u, b.v - v) < b.h * 20 + b.w + b.d);
  if (!near.length) return 0;
  let lost = 0, total = 0;
  for (const s of suns) {
    total += s.up;
    for (const b of near) {
      // Far end of the ray is where it climbs above the box; it is blocked if it crosses the footprint before that.
      const reach = b.h / s.up;
      if (wallCrosses([u, v], [u + s.du * reach, v + s.dv * reach], b.u - b.w / 2, b.v - b.d / 2, b.u + b.w / 2, b.v + b.d / 2)) {
        lost += s.up;
        break;
      }
    }
  }
  return lost / total;
}

/** Fill a roof of any shape with panels, keep clear of edges and obstacles, and work out the shade on each panel. */
export function layoutRoof(poly: Pt[], latDeg: number, s: LayoutSettings): Layout {
  const angle = wallAngle(poly);
  const roof = poly.map((p) => rotate(p, -angle));
  const boxes: Box[] = s.obstacles.map((o) => {
    const [u, v] = rotate([o.x, o.y], -angle);
    return { u, v, w: o.w, d: o.d, h: o.h };
  });
  const us = roof.map((p) => p[0]), vs = roof.map((p) => p[1]);
  const uMin = Math.min(...us) + s.setback_m, uMax = Math.max(...us) - s.setback_m;
  const vMin = Math.min(...vs) + s.setback_m, vMax = Math.max(...vs) - s.setback_m;
  const suns = yearOfSun(latDeg, angle);
  const tall = boxes.filter((b) => b.h > 0.2);
  const removed = new Set(s.removed);
  const found: (Panel & { row: number; col: number })[] = [];

  let v = vMin;
  for (let row = 0; v + PANEL_V <= vMax; row++) {
    for (let col = 0; ; col++) {
      const u = uMin + col * (PANEL_U + GAP);
      if (u + PANEL_U > uMax) break;
      const mid: Pt = [u + PANEL_U / 2, v + PANEL_V / 2];
      if (!inside(mid, roof)) continue;
      const g = Math.max(s.setback_m - 1e-6, 0);
      if (roof.some((a, i) => wallCrosses(a, roof[(i + 1) % roof.length], u - g, v - g, u + PANEL_U + g, v + PANEL_V + g))) continue;
      const c = OBSTACLE_CLEARANCE;
      if (boxes.some((b) => u < b.u + b.w / 2 + c && u + PANEL_U > b.u - b.w / 2 - c && v < b.v + b.d / 2 + c && v + PANEL_V > b.v - b.d / 2 - c)) continue;
      const [x, y] = rotate(mid, angle);
      found.push({ id: `${row}:${col}`, x, y, row, col, shade: tall.length ? blockedShare(mid[0], mid[1], tall, suns) * DIRECT_SHARE : 0 });
    }
    v += PANEL_V + GAP + (s.walkway_every > 0 && (row + 1) % s.walkway_every === 0 ? WALKWAY : 0);
  }

  let panels = found.filter((p) => !removed.has(p.id));
  if (s.target_panels != null && s.target_panels < panels.length) {
    // Sunniest first (in 2% steps), then row by row so the array stays in one block.
    panels = [...panels]
      .sort((a, b) => Math.round(a.shade * 50) - Math.round(b.shade * 50) || a.row - b.row || a.col - b.col)
      .slice(0, s.target_panels);
  }
  return {
    angle, available: found.length,
    panels: panels.map(({ id, x, y, shade }) => ({ id, x, y, shade })),
    shadeLoss: panels.length ? panels.reduce((t, p) => t + p.shade, 0) / panels.length : 0,
  };
}

export const kwpOf = (panels: number) => (panels * PANEL_WATT) / 1000;
