// Everything that makes the 3D roof look like a real place. All surfaces are painted in code;
// the roads, water and land use on the ground are real OpenStreetMap data.
// Three.js axes: x = east, y = up, z = south.
import * as THREE from "three";

import { ridgeOf, rotate, type Obstacle, type Pt, type Sun } from "./roof";

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Small repeatable random numbers, so the scene looks the same every time. */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, strength: number) {
  const r = random(7);
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${strength * r()})` : `rgba(0,0,0,${strength * r()})`;
    const s = 1 + r() * 3;
    g.fillRect(r() * w, r() * h, s, s);
  }
}

export interface Textures { roof: THREE.Texture; wall: THREE.Texture; cladding: THREE.Texture; panel: THREE.Texture; leaf: THREE.Texture; zone: THREE.Texture }

export function makeTextures(): Textures {
  return {
    // 2 m of metal roofing: a raised rib every 25 cm, with a joint and some weathering.
    roof: paint(256, 256, (g) => {
      g.fillStyle = "#b3bcc0"; g.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 32) {
        const s = g.createLinearGradient(x, 0, x + 32, 0);
        s.addColorStop(0, "rgba(255,255,255,.5)"); s.addColorStop(0.14, "rgba(255,255,255,.1)");
        s.addColorStop(0.2, "rgba(30,40,45,.4)"); s.addColorStop(0.34, "rgba(0,0,0,0)"); s.addColorStop(1, "rgba(0,0,0,.05)");
        g.fillStyle = s; g.fillRect(x, 0, 32, 256);
      }
      speckle(g, 256, 256, 500, 0.06);
    }),
    // One 24 m stretch of factory wall, full height: plinth, cladding, window strip, doors.
    wall: paint(1536, 512, (g) => {
      cladding(g, 1536, 512);
      for (let x = 60; x < 1500; x += 128) {
        const glass = g.createLinearGradient(0, 110, 0, 185);
        glass.addColorStop(0, "#6f8ea1"); glass.addColorStop(1, "#33495a");
        g.fillStyle = "#eceeed"; g.fillRect(x - 5, 105, 106, 85);
        g.fillStyle = glass; g.fillRect(x, 110, 46, 75); g.fillRect(x + 50, 110, 46, 75);
      }
      for (const x of [180, 820]) {
        g.fillStyle = "#59636a"; g.fillRect(x - 10, 236, 290, 276);
        g.fillStyle = "#9aa5ab"; g.fillRect(x, 246, 270, 266);
        g.fillStyle = "rgba(0,0,0,.16)"; for (let y = 246; y < 512; y += 14) g.fillRect(x, y, 270, 4);
      }
      g.fillStyle = "#3f5563"; g.fillRect(1290, 350, 66, 162);
      g.fillStyle = "#c9b458"; g.fillRect(1345, 430, 5, 14);
    }),
    cladding: paint(512, 512, (g) => cladding(g, 512, 512)),
    // One solar panel: 24 × 6 half cells in an aluminium frame.
    panel: paint(512, 256, (g) => {
      g.fillStyle = "#0b1526"; g.fillRect(0, 0, 512, 256);
      for (let i = 0; i < 24; i++) for (let j = 0; j < 6; j++) {
        const x = 10 + i * 20.5 + (i > 11 ? 3 : 0), y = 10 + j * 39.4;
        const s = g.createLinearGradient(x, y, x + 19, y + 38);
        s.addColorStop(0, "#1b3158"); s.addColorStop(1, "#12233f");
        g.fillStyle = s; g.fillRect(x, y, 19, 38);
      }
      g.strokeStyle = "rgba(190,205,220,.16)"; g.lineWidth = 1;
      for (let y = 14; y < 250; y += 6.5) { g.beginPath(); g.moveTo(8, y); g.lineTo(504, y); g.stroke(); }
      g.strokeStyle = "#c3cad0"; g.lineWidth = 8; g.strokeRect(2, 2, 508, 252);
    }, false),
    leaf: paint(256, 256, (g) => {
      g.fillStyle = "#4c6b35"; g.fillRect(0, 0, 256, 256);
      const r = random(11);
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = `hsl(${88 + r() * 24} ${30 + r() * 18}% ${18 + r() * 24}%)`;
        g.beginPath(); g.ellipse(r() * 256, r() * 256, 3 + r() * 6, 2 + r() * 3, r() * 3, 0, 7); g.fill();
      }
    }),
    zone: paint(64, 64, (g) => {
      g.clearRect(0, 0, 64, 64);
      g.fillStyle = "rgba(220,38,38,.22)"; g.fillRect(0, 0, 64, 64);
      g.strokeStyle = "rgba(220,38,38,.85)"; g.lineWidth = 7;
      for (const d of [-64, 0, 64]) { g.beginPath(); g.moveTo(d, 64); g.lineTo(d + 64, 0); g.stroke(); }
    }),
  };
}

function cladding(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = "#dfe1dc"; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 16) { g.fillStyle = "rgba(60,70,75,.13)"; g.fillRect(x, 0, 4, h); g.fillStyle = "rgba(255,255,255,.4)"; g.fillRect(x + 4, 0, 3, h); }
  g.fillStyle = "#46606e"; g.fillRect(0, 0, w, 34); // fascia
  g.fillStyle = "#a6a8a2"; g.fillRect(0, h - 56, w, 56); // concrete plinth
  speckle(g, w, h, w, 0.06);
}

let cloudPicture: HTMLCanvasElement | null = null;
/** The clouds are the same all day, so they are painted once. */
function clouds(W: number, H: number) {
  if (cloudPicture) return cloudPicture;
  cloudPicture = document.createElement("canvas");
  cloudPicture.width = W; cloudPicture.height = H;
  const g = cloudPicture.getContext("2d")!;
  const r = random(29);
  for (let c = 0; c < 15; c++) {
    const cx = r() * W, cy = H * 0.25 + r() * H * 0.19, wide = 30 + r() * 70;
    for (let i = 0; i < 16; i++) {
      const px = cx + (r() - 0.5) * wide * 2, py = cy + (r() - 0.6) * wide * 0.24, rad = 8 + r() * wide * 0.26;
      const puff = g.createRadialGradient(px, py, 0, px, py, rad);
      puff.addColorStop(0, "rgba(255,255,255,.36)"); puff.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = puff; g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
  }
  return cloudPicture;
}

/** A sky for this time of day, also used for reflections on glass and panels. */
export function makeSky(sun: Sun | null) {
  const W = 1024, H = 512;
  const low = sun ? Math.max(0, 1 - sun.up / 0.45) : 1;
  const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
  const top = sun ? mix("#3f7fc0", "#4a6f9e", low) : "#0c1626";
  const horizon = sun ? mix("#d6e6f0", "#f3cfa2", low) : "#26344a";
  const texture = paint(W, H, (g) => {
    const s = g.createLinearGradient(0, 0, 0, H / 2);
    s.addColorStop(0, top); s.addColorStop(0.65, mix(top, horizon, 0.55)); s.addColorStop(1, horizon);
    g.fillStyle = s; g.fillRect(0, 0, W, H / 2);
    g.fillStyle = sun ? "#98a488" : "#1c2420"; g.fillRect(0, H / 2, W, H / 2);
    g.fillStyle = horizon; g.fillRect(0, H / 2 - 1, W, 12); // hides where the ground ends
    if (!sun) return;
    const x = (Math.atan2(-sun.north, sun.east) / (2 * Math.PI) + 0.5) * W, y = H / 2 - (Math.asin(Math.min(1, sun.up)) / Math.PI) * H;
    const glow = g.createRadialGradient(x, y, 2, x, y, 120);
    glow.addColorStop(0, "rgba(255,255,245,1)"); glow.addColorStop(0.1, "rgba(255,248,220,.75)"); glow.addColorStop(1, "rgba(255,245,215,0)");
    g.fillStyle = glow; g.fillRect(0, 0, W, H / 2);
    g.drawImage(clouds(W, H), 0, 0);
  }, false);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return { texture, horizon };
}

// ---------- buildings ----------

/** Cut a shape along the line v = at and keep one side. */
function cut(poly: Pt[], at: number, upper: boolean): Pt[] {
  const keep = (p: Pt) => (upper ? p[1] >= at : p[1] <= at);
  const out: Pt[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    if (keep(a)) out.push(a);
    if (keep(a) !== keep(b) && a[1] !== at && b[1] !== at) out.push([a[0] + ((b[0] - a[0]) * (at - a[1])) / (b[1] - a[1]), at]);
  });
  return out;
}

/** Walls and roof for any outline. With a slope, the ridge runs along the longest wall. */
export function makeBuilding(outline: Pt[], height: number, angle: number, pitch: number, t: Textures, tint: { wall: string; roof: string }) {
  const ccw = THREE.ShapeUtils.area(outline.map(([x, y]) => new THREE.Vector2(x, y))) > 0 ? outline : [...outline].reverse();
  const uv = ccw.map((p) => rotate(p, -angle));
  const { mid, half } = ridgeOf(outline, angle);
  const slope = Math.tan((pitch * Math.PI) / 180);
  const top = (p: Pt) => height + Math.max(0, slope * (half - Math.abs(p[1] - mid)));
  const roofPos: number[] = [], roofUv: number[] = [], edge: number[] = [];
  const walls = { wall: { p: [] as number[], uv: [] as number[] }, cladding: { p: [] as number[], uv: [] as number[] } };
  const at = (p: Pt, y: number) => { const [x, n] = rotate(p, angle); return [x, y, -n]; };

  for (const part of pitch > 0 ? [cut(uv, mid, false), cut(uv, mid, true)] : [uv]) {
    if (part.length < 3) continue;
    for (const tri of THREE.ShapeUtils.triangulateShape(part.map(([x, y]) => new THREE.Vector2(x, y)), [])) {
      for (const i of tri) { roofPos.push(...at(part[i], top(part[i]))); roofUv.push(part[i][0] / 2, part[i][1] / 2); }
    }
    part.forEach((a, i) => {
      const b = part[(i + 1) % part.length];
      edge.push(...at(a, top(a)), ...at(b, top(b)));
      const ha = top(a), hb = top(b);
      if (!pitch || (Math.abs(a[1] - mid) < 1e-6 && Math.abs(b[1] - mid) < 1e-6)) return; // the ridge is not a wall
      // The part of the wall above the eaves, in plain cladding.
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) / 8, up = (h: number) => 0.2 + Math.min(0.7, (h - height) / 12);
      walls.cladding.p.push(...at(a, height), ...at(b, height), ...at(b, hb), ...at(a, height), ...at(b, hb), ...at(a, ha));
      walls.cladding.uv.push(0, 0.2, len, 0.2, len, up(hb), 0, 0.2, len, up(hb), 0, up(ha));
    });
  }
  uv.forEach((a, i) => {
    const b = uv[(i + 1) % uv.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const side = len >= 14 ? walls.wall : walls.cladding;
    // Whole bays only, so a door is never cut in half at a corner.
    const turns = side === walls.wall ? Math.max(1, Math.round(len / 24)) : len / 8;
    const strip = (to: typeof side, y0: number, y1: number, n: number, v0: number) => {
      to.p.push(...at(a, y0), ...at(b, y0), ...at(b, y1), ...at(a, y0), ...at(b, y1), ...at(a, y1));
      to.uv.push(0, v0, n, v0, n, 1, 0, v0, n, 1, 0, 1);
    };
    // Doors and windows keep a normal size; a taller building gets plain cladding above them.
    const ground = height > 13 ? 9 : height;
    strip(side, 0, ground, turns, 0);
    if (ground < height) strip(walls.cladding, ground, height, len / 8, 0.15);
  });
  const mesh = (p: number[], m: number[], map: THREE.Texture, color: string, metal: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(m, 2));
    g.computeVertexNormals();
    const o = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, color, roughness: metal ? 0.5 : 0.85, metalness: metal, side: THREE.DoubleSide }));
    o.castShadow = o.receiveShadow = true;
    return o;
  };
  const group = new THREE.Group();
  group.add(mesh(roofPos, roofUv, t.roof, tint.roof, 0.35));
  for (const k of ["wall", "cladding"] as const) if (walls[k].p.length) group.add(mesh(walls[k].p, walls[k].uv, t[k], tint.wall, 0));
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.Float32BufferAttribute(edge, 3));
  group.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: "#3d4a52", transparent: true, opacity: 0.5 })));
  return group;
}

// ---------- things on and around the roof ----------

export function makeThing(o: Obstacle, t: Textures, selected: boolean): THREE.Group {
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry, color: string, y: number, more: THREE.MeshStandardMaterialParameters = {}, x = 0, z = 0) => {
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...more }));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const { w, d, h } = o;
  if (o.kind === "tank") {
    const legs = Math.min(0.5, h * 0.2);
    add(new THREE.BoxGeometry(w * 0.86, 0.1, d * 0.86), "#6b757b", legs);
    for (const x of [-1, 1]) for (const z of [-1, 1]) add(new THREE.BoxGeometry(0.1, legs, 0.1), "#6b757b", legs / 2, {}, x * w * 0.36, z * d * 0.36);
    const body = add(new THREE.CylinderGeometry(0.5, 0.5, h - legs - h * 0.1, 40), "#d5dde1", legs + (h * 0.9 - legs) / 2, { metalness: 0.9, roughness: 0.28 });
    body.scale.set(w, 1, d);
    const lid = add(new THREE.SphereGeometry(0.5, 40, 12, 0, Math.PI * 2, 0, Math.PI / 2), "#d5dde1", h * 0.9, { metalness: 0.9, roughness: 0.28 });
    lid.scale.set(w, h * 0.2, d);
  } else if (o.kind === "unit") {
    add(new THREE.BoxGeometry(w, h - 0.15, d), "#eceeec", 0.15 + (h - 0.15) / 2);
    for (let i = 0; i < Math.round(h / 0.16); i++) add(new THREE.BoxGeometry(w * 0.9, 0.04, d + 0.03), "#aeb6b9", 0.3 + i * 0.16 * 0.85);
    const fans = Math.max(1, Math.round(w / 2)), r = Math.min(w / fans, d) * 0.38;
    for (let i = 0; i < fans; i++) add(new THREE.CylinderGeometry(r, r, 0.12, 28), "#3c464b", h + 0.05, {}, (i - (fans - 1) / 2) * (w / fans));
  } else if (o.kind === "skylight") {
    add(new THREE.BoxGeometry(w, 0.12, d), "#e7ebec", 0.06);
    add(new THREE.BoxGeometry(w - 0.12, 0.05, d - 0.12), "#a9d5e8", 0.13, { metalness: 0.4, roughness: 0.06 });
  } else if (o.kind === "block") {
    add(new THREE.BoxGeometry(w, h, d), "#ffffff", h / 2, { map: t.cladding });
    add(new THREE.BoxGeometry(w + 0.4, 0.15, d + 0.4), "#7c878c", h);
    add(new THREE.BoxGeometry(0.95, Math.min(2.1, h * 0.8), 0.06), "#3f5563", Math.min(2.1, h * 0.8) / 2, {}, 0, d / 2);
  } else if (o.kind === "zone") {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 2), uv.getY(i) * (d / 2));
    const m = add(g, "#ffffff", 0.1, { map: t.zone, transparent: true, depthWrite: false });
    m.castShadow = false;
  } else {
    const trunk = h * 0.38;
    add(new THREE.CylinderGeometry(h * 0.015 + 0.08, h * 0.025 + 0.12, trunk, 10), "#6d5844", trunk / 2);
    const r = random(Math.round(Math.abs(o.x * 13 + o.y * 7)) + 3);
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI * 2, out = i === 8 ? 0 : 0.27;
      const ball = add(new THREE.IcosahedronGeometry(1, 2), "#ffffff", h * (i === 8 ? 0.76 : 0.52 + r() * 0.18), { map: t.leaf, roughness: 1 }, Math.cos(a) * w * out, Math.sin(a) * d * out);
      ball.scale.set(w * 0.27, h * (0.17 + r() * 0.05), d * 0.27);
    }
  }
  if (selected) {
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w + 0.3, Math.max(h, 0.3) + 0.2, d + 0.3)), new THREE.LineBasicMaterial({ color: "#f59e0b", depthTest: false }));
    outline.position.y = Math.max(h, 0.3) / 2;
    outline.renderOrder = 5;
    group.add(outline);
  }
  return group;
}

/** A label that always faces the camera. `size` is its height in metres. */
export function makeLabel(text: string, size: number, color = "#0f172a") {
  const font = "600 44px system-ui, sans-serif";
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = font;
  const w = Math.ceil(probe.measureText(text).width) + 36;
  const map = paint(w, 72, (g) => {
    g.fillStyle = color; g.beginPath(); g.roundRect(0, 0, w, 72, 18); g.fill();
    g.font = font; g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(text, 18, 38);
  }, false);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, toneMapped: false }));
  s.scale.set((size * w) / 72, size, 1);
  s.renderOrder = 10;
  return s;
}

// ---------- ground ----------

const GRASS = "#7b8f5c";
export const GROUND_M = 1100;

/**
 * Paint the real roads, water and land use around a place onto a picture of the ground.
 * Uses OpenStreetMap data from OpenFreeMap. Returns null if the map cannot be loaded.
 */
export async function makeGround(lng: number, lat: number, signal: AbortSignal): Promise<THREE.Texture | null> {
  const ml = await import("maplibre-gl");
  // A tab in the background draws nothing, so wait until the page is really on screen.
  await new Promise(requestAnimationFrame);
  if (signal.aborted) return null;
  ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
  const px = 1024;
  const zoom = Math.log2((78271.517 * Math.cos((lat * Math.PI) / 180) * px) / GROUND_M);
  const box = document.createElement("div");
  box.style.cssText = `position:fixed;left:-${px * 2}px;top:0;width:${px}px;height:${px}px;pointer-events:none`;
  box.setAttribute("aria-hidden", "true");
  document.body.appendChild(box);
  const metres = (m: number) => (m * px) / GROUND_M;
  const road = (id: string, classes: string[], wide: number, color: string, dash?: number[]) => ({
    id, type: "line" as const, source: "osm", "source-layer": "transportation",
    filter: ["all", ["in", ["get", "class"], ["literal", classes]], ["!=", ["get", "brunnel"], "tunnel"]] as never,
    layout: { "line-cap": (dash ? "butt" : "round") as "butt" | "round", "line-join": "round" as const },
    paint: { "line-color": color, "line-width": metres(wide), ...(dash ? { "line-dasharray": dash } : {}) },
  });
  const big = ["motorway", "trunk", "primary"], mid = ["secondary", "tertiary"], small = ["minor", "service"];
  let map: InstanceType<typeof ml.Map> | null = null;
  try {
    map = new ml.Map({
      container: box, interactive: false, attributionControl: false, center: [lng, lat], zoom, pixelRatio: 2, fadeDuration: 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      style: {
        version: 8, sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
        layers: [
          { id: "bg", type: "background", paint: { "background-color": GRASS } },
          { id: "use", type: "fill", source: "osm", "source-layer": "landuse", paint: { "fill-color": ["match", ["get", "class"], ["industrial", "commercial", "retail"], "#989789", "residential", "#929879", GRASS] } },
          { id: "cover", type: "fill", source: "osm", "source-layer": "landcover", paint: { "fill-color": ["match", ["get", "class"], "wood", "#5f7a4a", "farmland", "#8fa068", "sand", "#cbbf9a", "#809a62"] } },
          { id: "water", type: "fill", source: "osm", "source-layer": "water", paint: { "fill-color": "#5f8796" } },
          road("edge-s", small, 8, "#b9b7ac"), road("edge-m", mid, 12, "#b9b7ac"), road("edge-b", big, 17, "#b9b7ac"),
          road("road-s", small, 6.5, "#5d6164"), road("road-m", mid, 10, "#585c5f"), road("road-b", big, 15, "#54585b"),
          road("line-s", small, 0.25, "#d9d9d2", [14, 18]), road("line-m", mid, 0.3, "#e8e6da", [14, 14]), road("line-b", big, 0.4, "#f0ecd8", [12, 10]),
        ],
      },
    });
    const ready = await new Promise<boolean>((done) => {
      const stop = setTimeout(() => done(false), 15_000);
      const end = (ok: boolean) => { clearTimeout(stop); done(ok); };
      map!.once("idle", () => end(true));
      signal.addEventListener("abort", () => end(false));
    });
    if (!ready || signal.aborted) return null;
    const source = map.getCanvas();
    return paint(2048, 2048, (g) => {
      g.drawImage(source, 0, 0, 2048, 2048);
      speckle(g, 2048, 2048, 60_000, 0.07);
      // Fade the edge into plain grass so the picture has no visible border.
      const fade = g.createRadialGradient(1024, 1024, 760, 1024, 1024, 1020);
      fade.addColorStop(0, "rgba(123,143,92,0)"); fade.addColorStop(1, GRASS);
      g.fillStyle = fade; g.fillRect(0, 0, 2048, 2048);
    }, false);
  } catch {
    return null;
  } finally {
    map?.remove();
    box.remove();
  }
}

export const GROUND_COLOR = GRASS;
