import assert from "node:assert/strict";
import { test } from "node:test";

import { PANEL_U, PANEL_V, inside, layoutRoof, sunAt, toMetres, wallAngle } from "../src/lib/roof.ts";

const LAT = 1.6;
const base = { setback_m: 1, walkway_every: 0, obstacles: [], removed: [], target_panels: null };
const box = [[-20, -10], [20, -10], [20, 10], [-20, 10]];
const lShape = [[-20, -15], [20, -15], [20, 0], [0, 0], [0, 15], [-20, 15]];
const turn = (poly, a) => poly.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);

function corners(p, angle) {
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const u = (a * PANEL_U) / 2, v = (b * PANEL_V) / 2;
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
