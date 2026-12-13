"use client";
// 3D view of one real roof, drawn from its outline. Three.js axes: x = east, y = up, z = south.
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { useI18n } from "@/lib/i18n";
import { useTouch } from "@/lib/useTouch";
import { DEFAULT_NEIGHBOUR_HEIGHT, inside, panelType, roofRise, rotate, sunAt, wallAngle, type Layout, type Obstacle, type Pt } from "@/lib/roof";
import { GROUND_COLOR, GROUND_M, makeBuilding, makeGround, makeLabel, makeSky, makeTextures, makeThing } from "@/lib/scenery";

export type ViewName = "3d" | "top" | "front";
export interface SceneHandle { view: (v: ViewName) => void; picture: () => string | null }

export interface SceneProps {
  outline: Pt[];
  origin: Pt;
  neighbours?: Pt[][];
  neighbourHeight?: number;
  lat: number;
  height: number;
  pitch?: number;
  portrait?: boolean;
  layout: Layout;
  obstacles: Obstacle[];
  selected?: number | null;
  /** Month 0-11 and local solar hour, for the shadows. */
  month: number;
  hour: number;
  showShade?: boolean;
  showSizes?: boolean;
  /** panel: brush panels away. add: brush panels onto empty spots. area: drag a box to fill it. */
  mode?: "look" | "panel" | "add" | "area" | "place" | "measure";
  /** Place on the ground instead of the roof (trees). */
  onGround?: boolean;
  measure?: Pt[];
  handle?: Ref<SceneHandle>;
  onPanels?: (ids: string[]) => void;
  onAdd?: (ids: string[]) => void;
  onPlace?: (x: number, y: number) => void;
  onMeasure?: (p: Pt) => void;
  onSelect?: (index: number | null) => void;
  onMove?: (index: number, x: number, y: number) => void;
  label: string;
  /** The how-to-move line in the corner; off where the page shows it elsewhere. */
  showHint?: boolean;
}

function clear(group: THREE.Group) {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const x of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) {
      if (o instanceof THREE.Sprite) (x as THREE.SpriteMaterial).map?.dispose(); // labels own their picture
      x.dispose();
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
  group.clear();
}

class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 1, 6000);
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  site = new THREE.Group();
  panels = new THREE.Group();
  things = new THREE.Group();
  marks = new THREE.Group();
  /** Empty spots where a panel can be added, and the box being dragged. */
  spots = new THREE.Group();
  box = new THREE.Group();
  sun = new THREE.DirectionalLight("#fff3dc", 3);
  fill = new THREE.HemisphereLight("#dcebf7", "#8f987c", 1);
  textures = makeTextures();
  ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  pmrem: THREE.PMREMGenerator;
  sky: THREE.Texture | null = null;
  env: THREE.WebGLRenderTarget | null = null;
  private envTimer = 0;
  ids: string[] = [];
  spotIds: string[] = [];
  radius = 50;
  height = 9;
  /** Outline the camera was last aimed at. Kept here so a new view always aims itself. */
  framed: Pt[] | null = null;
  private frame = 0;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    host.appendChild(this.renderer.domElement);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.normalBias = 0.12;
    this.sun.shadow.radius = 3;
    const far = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: GROUND_COLOR, roughness: 1 }));
    far.rotation.x = -Math.PI / 2;
    far.position.y = -0.4;
    // The map picture is in web-map scale, which is slightly longer north-south than real metres.
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_M, GROUND_M * (110_574 / 111_320)), new THREE.MeshStandardMaterial({ color: GROUND_COLOR, roughness: 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(far, this.ground, this.site, this.panels, this.things, this.marks, this.spots, this.box, this.fill, this.sun, this.sun.target);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.maxPolarAngle = Math.PI / 2.08;
    // Like a web map: drag moves the view across the ground, right-drag (or Ctrl/Shift-drag) turns it,
    // on a phone one finger moves and two fingers turn and zoom.
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener("change", this.keepNear);
  }

  /** Don't let the view wander off so far that the building is lost. */
  keepNear = () => {
    const t = this.controls.target, max = this.radius * 4 + 60, d = Math.hypot(t.x, t.z);
    if (d > max) {
      const k = max / d - 1, dx = t.x * k, dz = t.z * k;
      t.x += dx; t.z += dz;
      this.camera.position.x += dx; this.camera.position.z += dz;
    }
    this.draw();
  };

  /** Draw once on the next frame; nothing runs while the view is still. */
  draw = () => {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.renderer.render(this.scene, this.camera); });
  };

  resize = () => {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  };

  look = (view: ViewName) => {
    const d = this.radius / Math.sin((this.camera.fov * Math.PI) / 360) / Math.min(1, this.camera.aspect * 1.1);
    const at: Record<ViewName, [number, number, number]> = { "3d": [-0.56, 0.27, 0.72], top: [0, 1, 0.001], front: [0, 0.16, 1] };
    const [x, y, z] = at[view].map((n) => n * (view === "3d" ? 0.88 : 1));
    this.camera.position.set(x * d, this.height + y * d, z * d);
    this.controls.target.set(0, this.height * 0.6, 0);
    this.controls.minDistance = 6;
    this.controls.maxDistance = d * 3;
    this.controls.update();
    this.draw();
  };

  picture = () => { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL("image/png"); };

  setSky(sun: ReturnType<typeof sunAt>) {
    const { texture, horizon } = makeSky(sun);
    this.sky?.dispose();
    this.sky = texture;
    this.scene.background = texture;
    // Reflections are slow to prepare, so while the sun is moving they wait until it stops.
    clearTimeout(this.envTimer);
    if (this.env) this.envTimer = window.setTimeout(this.reflect, 300); else this.reflect();
    this.scene.fog = new THREE.Fog(horizon, this.radius * 6 + 250, this.radius * 18 + 1600);
  }

  private reflect = () => {
    if (!this.sky) return;
    const env = this.pmrem.fromEquirectangular(this.sky);
    this.env?.dispose();
    this.env = env;
    this.scene.environment = env.texture;
    this.draw();
  };

  dispose() {
    clearTimeout(this.envTimer);
    cancelAnimationFrame(this.frame);
    this.controls.dispose();
    for (const g of [this.site, this.panels, this.things, this.marks, this.spots, this.box]) clear(g);
    for (const t of Object.values(this.textures)) t.dispose();
    this.ground.material.map?.dispose();
    this.sky?.dispose();
    this.env?.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

const HIT = new THREE.Color("#ff8a00");
const SPOT = new THREE.Color("#7fb2f0");
const ADD = new THREE.Color("#1d4ed8");

/** The ids of the empty spots inside a box drawn from a to b, both in the site frame. */
function spotsInBox(spots: Layout["free"], angle: number, a: Pt, b: Pt): string[] {
  const [ua, va] = rotate(a, -angle), [ub, vb] = rotate(b, -angle);
  const [u0, u1] = [Math.min(ua, ub), Math.max(ua, ub)], [v0, v1] = [Math.min(va, vb), Math.max(va, vb)];
  return spots.filter((p) => { const [u, v] = rotate([p.x, p.y], -angle); return u >= u0 && u <= u1 && v >= v0 && v <= v1; }).map((p) => p.id);
}

export default function RoofScene(props: SceneProps) {
  const { outline, origin, neighbours, neighbourHeight = DEFAULT_NEIGHBOUR_HEIGHT, lat, height, pitch = 0, portrait = false, layout, obstacles, selected,
    month, hour, showShade, showSizes, mode = "look", measure, handle, label, showHint = true } = props;
  const { t } = useI18n();
  const touch = useTouch();
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });

  useImperativeHandle(handle, () => ({ view: (v) => world.current?.look(v), picture: () => world.current?.picture() ?? null }), []);

  // Create the view once, and handle clicks and drags.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let w: World;
    try { w = new World(el); } catch { el.textContent = "3D view is not available on this device."; return; }
    world.current = w;
    const ro = new ResizeObserver(w.resize);
    ro.observe(el);
    const ray = new THREE.Raycaster();
    const canvas = w.renderer.domElement;
    let down: { x: number; y: number; thing: number | null; brush: Set<string> | null; painting?: boolean; box: [Pt, Pt] | null } | null = null;
    const aim = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), w.camera);
    };
    const pointAt = (y: number): Pt | null => {
      const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
      return p ? [p.x, -p.z] : null;
    };
    /** Where the pointer meets the roof, allowing for its slope. */
    const roofPoint = (): Pt | null => {
      const { outline: o, height: h, pitch: s = 0 } = latest.current;
      const rise = roofRise(o, wallAngle(o), s);
      let p = pointAt(h);
      for (let i = 0; i < 4 && p && s; i++) p = pointAt(h + rise(p).rise);
      return p;
    };
    const thingAt = () => {
      let o: THREE.Object3D | null = ray.intersectObjects(w.things.children, true)[0]?.object ?? null;
      while (o && o.userData.index == null) o = o.parent;
      return o ? (o.userData.index as number) : null;
    };
    const brush = () => {
      const adding = latest.current.mode === "add";
      const hit = ray.intersectObjects((adding ? w.spots : w.panels).children, false)[0];
      if (hit?.instanceId == null || !down?.brush) return;
      const mesh = hit.object as THREE.InstancedMesh;
      down.brush.add((adding ? w.spotIds : w.ids)[hit.instanceId]);
      mesh.setColorAt(hit.instanceId, adding ? ADD : HIT);
      mesh.instanceColor!.needsUpdate = true;
      w.draw();
    };
    /** Draw the box being dragged, just above the roof. */
    const drawBox = ([a, b]: [Pt, Pt]) => {
      clear(w.box);
      const { outline: o, height: h, pitch: s = 0 } = latest.current;
      const angle = wallAngle(o), rise = roofRise(o, angle, s);
      const [ua, va] = rotate(a, -angle), [ub, vb] = rotate(b, -angle);
      const corners = ([[ua, va], [ub, va], [ub, vb], [ua, vb]] as Pt[]).map((c) => {
        const p = rotate(c, angle);
        return new THREE.Vector3(p[0], h + rise(p).rise + 0.25, -p[1]);
      });
      const fill = new THREE.BufferGeometry().setFromPoints([corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]]);
      const look = { depthTest: false, transparent: true };
      const area = new THREE.Mesh(fill, new THREE.MeshBasicMaterial({ color: "#2563eb", opacity: 0.18, side: THREE.DoubleSide, ...look }));
      const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(corners), new THREE.LineBasicMaterial({ color: "#1d4ed8", ...look }));
      area.renderOrder = edge.renderOrder = 9;
      w.box.add(area, edge);
      w.draw();
    };
    const press = (e: PointerEvent) => {
      if (e.button !== 0) return;
      aim(e);
      const p = latest.current;
      const thing = p.onMove && (p.mode ?? "look") === "look" ? thingAt() : null;
      const start = p.mode === "area" ? roofPoint() : null;
      down = { x: e.clientX, y: e.clientY, thing, brush: p.mode === "panel" || p.mode === "add" ? new Set() : null, box: start ? [start, start] : null };
      if (thing != null) { w.controls.enabled = false; p.onSelect?.(thing); }
      if (down.brush) {
        brush();
        // A drag that starts on the roof paints, even from a gap between panels. Off the roof, it moves the view.
        const at = roofPoint();
        if (down.brush.size || (at && inside(at, p.outline))) { w.controls.enabled = false; down.painting = true; }
      }
      if (down.box) w.controls.enabled = false;
    };
    const move = (e: PointerEvent) => {
      if (!down) return;
      if (down.box) {
        aim(e);
        const to = roofPoint();
        if (to) { down.box[1] = to; drawBox(down.box); }
        return;
      }
      if (down.painting) {
        // A fast drag reports few positions, so check the points in between too.
        const { x, y } = down, n = Math.min(200, Math.ceil(Math.hypot(e.clientX - x, e.clientY - y) / 4));
        for (let i = 1; i <= n; i++) { aim({ clientX: x + ((e.clientX - x) * i) / n, clientY: y + ((e.clientY - y) * i) / n }); brush(); }
        down.x = e.clientX; down.y = e.clientY;
        return;
      }
      if (down.thing == null || Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
      aim(e);
      const p = latest.current.obstacles[down.thing]?.kind === "tree" ? pointAt(0) : roofPoint();
      const mesh = w.things.children.find((c) => c.userData.index === down!.thing);
      if (p && mesh) { mesh.position.x = p[0]; mesh.position.z = -p[1]; mesh.userData.moved = p; w.draw(); }
    };
    const release = (e: PointerEvent) => {
      w.controls.enabled = true;
      const start = down;
      down = null;
      if (!start) return;
      const p = latest.current;
      if (start.box) {
        clear(w.box); w.draw();
        const ids = spotsInBox(p.layout.free, p.layout.angle, start.box[0], start.box[1]);
        if (ids.length) p.onAdd?.(ids);
        return;
      }
      if (start.brush) { if (start.brush.size) (p.mode === "add" ? p.onAdd : p.onPanels)?.([...start.brush]); return; }
      if (start.thing != null) {
        const to = w.things.children.find((c) => c.userData.index === start.thing)?.userData.moved as Pt | undefined;
        if (to) p.onMove?.(start.thing, to[0], to[1]);
        return;
      }
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5 || e.target !== canvas) return;
      aim(e);
      if (p.mode === "place" || p.mode === "measure") {
        const at = p.mode === "place" && p.onGround ? pointAt(0) : roofPoint();
        if (at) { if (p.mode === "place") p.onPlace?.(at[0], at[1]); else p.onMeasure?.(at); }
        return;
      }
      p.onSelect?.(null);
    };
    canvas.addEventListener("pointerdown", press);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", release);
    return () => {
      ro.disconnect();
      canvas.removeEventListener("pointerdown", press);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      w.dispose();
      world.current = null;
    };
  }, []);

  // The building and the buildings around it.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.site);
    w.radius = Math.max(...outline.map(([x, y]) => Math.hypot(x, y)));
    w.height = height;
    w.site.add(makeBuilding(outline, height, wallAngle(outline), pitch, w.textures, { wall: "#ffffff", roof: "#ffffff" }));
    const walls = ["#e6ddcd", "#d5dde0", "#e9e7e0", "#d9d2c5"], roofs = ["#c9c3b8", "#a9b6bd", "#b7a79a", "#cfd3d2"];
    (neighbours ?? []).forEach((n, i) => w.site.add(makeBuilding(n, neighbourHeight, wallAngle(n), 0, w.textures, { wall: walls[i % 4], roof: roofs[(i * 3) % 4] })));
    if (w.framed !== outline) { w.framed = outline; w.resize(); w.look("3d"); }
    w.draw();
  }, [outline, neighbours, neighbourHeight, height, pitch]);

  // Real roads and land use on the ground. The view works without them.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    const stop = new AbortController();
    makeGround(origin[0], origin[1], stop.signal).then((map) => {
      if (!map) return;
      if (stop.signal.aborted || world.current !== w) { map.dispose(); return; }
      w.ground.material.map?.dispose();
      w.ground.material.map = map;
      w.ground.material.color.set("#ffffff");
      w.ground.material.needsUpdate = true;
      w.draw();
    });
    return () => stop.abort();
  }, [origin]);

  // Panels.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.panels);
    w.ids = layout.panels.map((p) => p.id);
    if (layout.panels.length) {
      const type = panelType(layout.watt);
      // The shade view uses plain colours, because red is hard to see through the dark cells.
      const face = showShade
        ? new THREE.MeshStandardMaterial({ roughness: 0.8 })
        : new THREE.MeshStandardMaterial({ map: w.textures.panel, roughness: 0.16, metalness: 0.35, envMapIntensity: 1.15 });
      const rim = new THREE.MeshStandardMaterial({ color: "#b9c1c7", roughness: 0.4, metalness: 0.8 });
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(type.long, 0.045, type.short), [rim, rim, face, rim, rim, rim], layout.panels.length);
      const t = new THREE.Object3D();
      const tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), flat = new THREE.Quaternion();
      turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), layout.angle);
      flat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), portrait ? Math.PI / 2 : 0);
      const rise = roofRise(outline, layout.angle, pitch);
      const good = new THREE.Color(showShade ? "#2f66b8" : "#ffffff"), poor = new THREE.Color("#e8261a"), c = new THREE.Color();
      layout.panels.forEach((p, i) => {
        const r = rise([p.x, p.y]);
        t.position.set(p.x, height + r.rise + 0.13, -p.y);
        // North of the ridge the roof falls to the north (-z), south of it to the south.
        tilt.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-r.side * pitch * Math.PI) / 180);
        t.quaternion.copy(turn).multiply(tilt).multiply(flat);
        t.updateMatrix();
        m.setMatrixAt(i, t.matrix);
        m.setColorAt(i, showShade ? c.copy(good).lerp(poor, Math.min(p.shade / 0.15, 1)) : good);
      });
      m.castShadow = m.receiveShadow = true;
      w.panels.add(m);
    }
    w.draw();
  }, [layout, outline, height, pitch, portrait, showShade]);

  // Empty spots, shown only while adding panels.
  const adding = mode === "add" || mode === "area";
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.spots);
    w.spotIds = adding ? layout.free.map((p) => p.id) : [];
    if (adding && layout.free.length) {
      const type = panelType(layout.watt);
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(type.long * 0.96, 0.02, type.short * 0.94),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }), layout.free.length);
      const t = new THREE.Object3D();
      const tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), flat = new THREE.Quaternion();
      turn.setFromAxisAngle(new THREE.Vector3(0, 1, 0), layout.angle);
      flat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), portrait ? Math.PI / 2 : 0);
      const rise = roofRise(outline, layout.angle, pitch);
      layout.free.forEach((p, i) => {
        const r = rise([p.x, p.y]);
        t.position.set(p.x, height + r.rise + 0.1, -p.y);
        tilt.setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-r.side * pitch * Math.PI) / 180);
        t.quaternion.copy(turn).multiply(tilt).multiply(flat);
        t.updateMatrix();
        m.setMatrixAt(i, t.matrix);
        m.setColorAt(i, SPOT);
      });
      w.spots.add(m);
    }
    w.draw();
  }, [adding, layout, outline, height, pitch, portrait]);

  // Things on and around the roof.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.things);
    const angle = wallAngle(outline);
    const rise = roofRise(outline, angle, pitch);
    obstacles.forEach((o, i) => {
      const g = makeThing(o, w.textures, selected === i);
      const r = o.kind === "tree" ? { rise: -height, side: 0 } : rise([o.x, o.y]);
      g.position.set(o.x, height + r.rise, -o.y);
      g.rotation.y = angle;
      if (o.kind === "zone" || o.kind === "skylight") g.rotateX((-r.side * pitch * Math.PI) / 180);
      g.userData.index = i;
      w.things.add(g);
    });
    w.draw();
  }, [obstacles, selected, height, pitch, outline]);

  // Wall lengths and the measuring line.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.marks);
    const size = Math.max(1.1, w.radius * 0.045);
    const rise = roofRise(outline, wallAngle(outline), pitch);
    const at = (p: Pt, lift = 0.6) => new THREE.Vector3(p[0], height + rise(p).rise + lift, -p[1]);
    const note = (a: Pt, b: Pt, color: string) => {
      const l = makeLabel(`${Math.hypot(b[0] - a[0], b[1] - a[1]).toFixed(1)} m`, size, color);
      l.position.copy(at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], size * 0.7));
      w.marks.add(l);
    };
    if (showSizes) outline.forEach((a, i) => { const b = outline[(i + 1) % outline.length]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > w.radius * 0.12) note(a, b, "#0f172a"); });
    if (measure?.length) {
      for (const p of measure) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(size * 0.22, 16, 12), new THREE.MeshBasicMaterial({ color: "#e11d48", depthTest: false }));
        dot.position.copy(at(p, 0.2));
        dot.renderOrder = 9;
        w.marks.add(dot);
      }
      if (measure.length === 2) {
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(measure.map((p) => at(p, 0.2))), new THREE.LineBasicMaterial({ color: "#e11d48", depthTest: false }));
        line.renderOrder = 9;
        w.marks.add(line);
        note(measure[0], measure[1], "#e11d48");
      }
    }
    w.draw();
  }, [showSizes, measure, outline, height, pitch]);

  // Sun, shadows and sky.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    const s = sunAt(lat, month, hour);
    const low = s ? Math.max(0, 1 - s.up / 0.45) : 1;
    w.sun.intensity = s ? 1.6 + 2.9 * s.up : 0;
    w.sun.color.set("#fff6e6").lerp(new THREE.Color("#ffb066"), low * 0.8);
    w.fill.intensity = s ? 0.15 + 0.2 * s.up : 0.25;
    w.scene.environmentIntensity = s ? 0.5 : 0.2;
    if (s) {
      const r = w.radius * 1.5 + 45, d = r * 3 + 100;
      w.sun.position.set(s.east * d, s.up * d, -s.north * d);
      Object.assign(w.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: d * 2 });
      w.sun.shadow.camera.updateProjectionMatrix();
    }
    w.setSky(s);
    w.draw();
  }, [lat, month, hour, outline]);

  return (
    <div className="relative h-full w-full">
      <div ref={host} role="img" aria-label={label} className="h-full w-full" style={{ cursor: mode === "look" ? "grab" : "crosshair" }} />
      {mode === "look" && showHint && (
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-slate-900/70 px-2 py-1 text-xs text-white print:hidden">
          {t(touch ? "ds_hint_look_touch" : "ds_hint_look")}
        </p>
      )}
    </div>
  );
}
