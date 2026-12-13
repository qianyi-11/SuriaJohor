import assert from "node:assert/strict";
import { test } from "node:test";

import { bestGrid, inside, kwpOf, layoutRoof, pointOnRoof, ridgeOf, roofRise, rotate, sunAt, toMetres, wallAngle } from "../src/lib/roof.ts";

const PANEL_U = 2.28, PANEL_V = 1.13;

const LAT = 1.6;
const base = { setback_m: 1, walkway_every: 0, obstacles: [], removed: [], target_panels: null };
const box = [[-20, -10], [20, -10], [20, 10], [-20, 10]];
const lShape = [[-20, -15], [20, -15], [20, 0], [0, 0], [0, 15], [-20, 15]];
const turn = (poly, a) => poly.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);

function corners(p, angle, size = { u: PANEL_U, v: PANEL_V }) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const u = (a * size.u) / 2, v = (b * size.v) / 2;
    return [p.x + u * Math.cos(angle) - v * Math.sin(angle), p.y + u * Math.sin(angle) + v * Math.cos(angle)];
  });
}

test("every panel corner stays on the roof, whatever its shape or direction", () => {
  for (const poly of [box, lShape, turn(lShape, 0.6), turn(box, 1.1)]) {
    const l = layoutRoof(poly, LAT, base);
    assert.ok(l.panels.length > 50);
    for (const p of l.panels) for (const c of corners(p, l.angle)) assert.ok(inside(c, poly));
  }
});

test("turning the building does not change how many panels fit", () => {
  const a = layoutRoof(box, LAT, base).panels.length;
  const b = layoutRoof(turn(box, 0.4), LAT, base).panels.length;
  assert.ok(Math.abs(a - b) <= 16, `${a} vs ${b}`);
});

test("a wider edge gap and walkways leave room for fewer panels", () => {
  const full = layoutRoof(box, LAT, base).panels.length;
  assert.ok(layoutRoof(box, LAT, { ...base, setback_m: 3 }).panels.length < full);
  assert.ok(layoutRoof(box, LAT, { ...base, walkway_every: 3 }).panels.length < full);
});

test("no panel sits on an obstacle, and tall ones cast shade", () => {
  const tank = { kind: "tank", x: 0, y: 0, w: 4, d: 4, h: 3 };
  const l = layoutRoof(box, LAT, { ...base, obstacles: [tank] });
  for (const p of l.panels) assert.ok(Math.abs(p.x) >= 2 + PANEL_U / 2 || Math.abs(p.y) >= 2 + PANEL_V / 2);
  assert.ok(l.shadeLoss > 0 && l.shadeLoss < 0.2);
  const near = l.panels.reduce((a, b) => (Math.hypot(a.x, a.y) < Math.hypot(b.x, b.y) ? a : b));
  const far = l.panels.reduce((a, b) => (Math.hypot(a.x, a.y) > Math.hypot(b.x, b.y) ? a : b));
  assert.ok(near.shade > far.shade);
});

test("a flat skylight takes space but casts no shade", () => {
  const l = layoutRoof(box, LAT, { ...base, obstacles: [{ kind: "skylight", x: 0, y: 0, w: 6, d: 1.2, h: 0 }] });
  assert.equal(l.shadeLoss, 0);
  assert.ok(l.panels.length < layoutRoof(box, LAT, base).panels.length);
});

test("a panel target keeps the sunniest panels, and removed panels stay away", () => {
  const obstacles = [{ kind: "block", x: 0, y: 0, w: 6, d: 5, h: 4 }];
  const all = layoutRoof(box, LAT, { ...base, obstacles });
  const some = layoutRoof(box, LAT, { ...base, obstacles, target_panels: 60 });
  assert.equal(some.panels.length, 60);
  assert.ok(some.shadeLoss < all.shadeLoss);
  const id = all.panels[0].id;
  assert.ok(!layoutRoof(box, LAT, { ...base, obstacles, removed: [id] }).panels.some((p) => p.id === id));
});

test("the sun rises in the east, sets in the west and is high at noon in Johor", () => {
  assert.ok(sunAt(LAT, 2, 8).east > 0.8);
  assert.ok(sunAt(LAT, 2, 16).east < -0.8);
  assert.ok(sunAt(LAT, 2, 12).up > 0.99);
  assert.ok(sunAt(LAT, 5, 12).north > 0.3); // June: sun to the north
  assert.ok(sunAt(LAT, 11, 12).north < -0.3); // December: sun to the south
  assert.equal(sunAt(LAT, 2, 22), null);
});

test("map coordinates become metres", () => {
  const m = toMetres([[103.65, 1.6], [103.651, 1.6], [103.651, 1.601], [103.65, 1.601], [103.65, 1.6]]);
  assert.equal(m.length, 4);
  assert.ok(Math.abs(Math.hypot(m[1][0] - m[0][0], m[1][1] - m[0][1]) - 111.3) < 0.5);
  assert.ok(Math.abs(wallAngle(m)) < 0.01);
});

test("other panel types and upright panels also stay on the roof", () => {
  for (const panel_watt of [550, 610, 650]) for (const portrait of [false, true]) {
    const l = layoutRoof(turn(lShape, 0.6), LAT, { ...base, panel_watt, portrait });
    assert.equal(l.watt, panel_watt);
    assert.ok(l.panels.length > 50);
    for (const p of l.panels) for (const c of corners(p, l.angle, l.size)) assert.ok(inside(c, turn(lShape, 0.6)));
  }
  assert.equal(kwpOf(100, 650), 65);
});

test("on a sloped roof no panel crosses the ridge, and the ridge is the highest point", () => {
  const poly = turn(box, 0.3);
  const l = layoutRoof(poly, LAT, { ...base, pitch_deg: 8 });
  const { mid, half } = ridgeOf(poly, l.angle);
  for (const p of l.panels) assert.ok(Math.abs(rotate([p.x, p.y], -l.angle)[1] - mid) >= l.size.v / 2 + 0.39);
  const at = roofRise(poly, l.angle, 8);
  const top = at(rotate([0, mid], l.angle)).rise, edge = at(rotate([0, mid + half], l.angle)).rise;
  assert.ok(Math.abs(top - Math.tan((8 * Math.PI) / 180) * half) < 1e-6);
  assert.ok(edge < 1e-6);
});

test("trees shade the roof only if they are taller than it, and take no roof space", () => {
  const tree = (h) => [{ kind: "tree", x: 24, y: 0, w: 7, d: 7, h }];
  const low = layoutRoof(box, LAT, { ...base, obstacles: tree(8) });
  const high = layoutRoof(box, LAT, { ...base, obstacles: tree(18) });
  assert.equal(low.shadeLoss, 0);
  assert.ok(high.shadeLoss > 0);
  assert.equal(high.panels.length, layoutRoof(box, LAT, base).panels.length);
});

test("a nearby building shades the roof only if it is taller", () => {
  const next = [[[26, -10], [46, -10], [46, 10], [26, 10]]];
  assert.equal(layoutRoof(box, LAT, { ...base, height_m: 9, neighbour_height_m: 7 }, next).shadeLoss, 0);
  const l = layoutRoof(box, LAT, { ...base, height_m: 9, neighbour_height_m: 25 }, next);
  const east = l.panels.reduce((a, b) => (a.x > b.x ? a : b)), west = l.panels.reduce((a, b) => (a.x < b.x ? a : b));
  assert.ok(east.shade > west.shade && west.shade > 0);
});

test("the best grid is never worse, and fits exactly the number it promises", () => {
  const slanted = [[-25, -12], [22, -12], [30, 4], [8, 15], [-20, 11]];
  const tank = { kind: "tank", x: 3, y: 1, w: 4, d: 4, h: 3 };
  let gained = 0;
  for (const poly of [box, lShape, slanted, turn(slanted, 0.8)]) for (const extra of [{}, { obstacles: [tank] }, { pitch_deg: 8 }, { setback_m: 0 }]) {
    const s = { ...base, ...extra };
    const { count, ...grid } = bestGrid(poly, s);
    const l = layoutRoof(poly, LAT, { ...s, ...grid });
    assert.equal(l.panels.length, count);
    for (const p of l.panels) for (const c of corners(p, l.angle, l.size)) assert.ok(inside(c, poly));
    for (const portrait of [false, true]) {
      const plain = layoutRoof(poly, LAT, { ...s, portrait }).panels.length;
      assert.ok(count >= plain);
      assert.ok(bestGrid(poly, s, portrait).count >= plain);
      gained += count - plain;
    }
  }
  assert.ok(gained > 0);
});

test("no start along the wall beats the one the best grid picks", () => {
  for (const portrait of [false, true]) {
    const best = bestGrid(lShape, base, portrait);
    for (let i = 0; i < 100; i++) {
      assert.ok(layoutRoof(lShape, LAT, { ...base, portrait, shift_u: i / 100, shift_v: best.shift_v }).panels.length <= best.count);
    }
  }
});

test("the map pin is always on the roof, even for a U shape", () => {
  const u = [[0, 0], [30, 0], [30, 20], [20, 20], [20, 5], [10, 5], [10, 20], [0, 20]];
  assert.ok(!inside([15, 11], u));
  assert.ok(inside(pointOnRoof([15, 11], u), u));
  assert.deepEqual(pointOnRoof([5, 10], u), [5, 10]);
  assert.deepEqual(pointOnRoof([1, 2], []), [1, 2]);
});

test("hand-placed panels are exactly the ones kept, and every other spot is free", () => {
  const all = layoutRoof(box, LAT, base);
  assert.equal(all.free.length, 0);
  const pick = all.panels.filter((_, i) => i % 3 === 0).map((p) => p.id);
  const mine = layoutRoof(box, LAT, { ...base, placed: pick });
  assert.deepEqual(mine.panels.map((p) => p.id).sort(), [...pick].sort());
  assert.equal(mine.panels.length + mine.free.length, all.available);
  // An empty roof shows every spot, and ids that no longer fit (for example under a new obstacle) are dropped.
  assert.equal(layoutRoof(box, LAT, { ...base, placed: [] }).free.length, all.available);
  const obstacles = [{ kind: "block", x: 0, y: 0, w: 6, d: 5, h: 0 }];
  const blocked = layoutRoof(box, LAT, { ...base, obstacles, placed: all.panels.map((p) => p.id) });
  assert.equal(blocked.panels.length, layoutRoof(box, LAT, { ...base, obstacles }).panels.length);
  // A panel limit still keeps the sunniest of the placed panels.
  assert.equal(layoutRoof(box, LAT, { ...base, placed: pick, target_panels: 5 }).panels.length, 5);
});
