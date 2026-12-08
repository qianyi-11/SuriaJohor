"use client";
// 3D view of one real roof. Everything is drawn from the building outline; no ready-made models.
// Three.js axes: x = east, y = up, z = south.
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { PANEL_U, PANEL_V, sunAt, wallAngle, type Layout, type Obstacle, type Pt } from "@/lib/roof";

export interface SceneProps {
  outline: Pt[];
  neighbours?: Pt[][];
  lat: number;
  height: number;
  layout: Layout;
  obstacles: Obstacle[];
  selected?: number | null;
  /** Month 0-11 and local solar hour, for the shadows. */
  month: number;
  hour: number;
  showShade?: boolean;
  mode?: "look" | "panel" | "place";
  onPanel?: (id: string) => void;
  onPlace?: (x: number, y: number) => void;
  onSelect?: (index: number | null) => void;
  onMove?: (index: number, x: number, y: number) => void;
  label: string;
}

const NEIGHBOUR_HEIGHT = 7;
const COLORS = { sky: "#dbe7f0", ground: "#a9b59c", wall: "#e9e6df", roof: "#8f9aa1", near: "#cfd2cd", panel: "#1d3557", tank: "#7aa6b8", unit: "#f3f4f3", skylight: "#bfe3f2", block: "#d9cdb8", selected: "#f59e0b" };

function panelTexture() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 64);
  g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 1;
  for (let x = 0; x <= 128; x += 10.67) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  for (let y = 0; y <= 64; y += 10.67) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  g.strokeStyle = "#e8edf2"; g.lineWidth = 4; g.strokeRect(1, 1, 126, 62);
  return new THREE.CanvasTexture(c);
}

function prism(poly: Pt[], h: number, side: THREE.Material, top: THREE.Material) {
  const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, [top, side]);
  m.castShadow = m.receiveShadow = true;
  m.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 20), new THREE.LineBasicMaterial({ color: "#5d676d", transparent: true, opacity: 0.55 })));
  return m;
}

function clear(group: THREE.Group) {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const x of m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : []) x.dispose();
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
  sun = new THREE.DirectionalLight("#fff6e0", 3);
  sky = new THREE.HemisphereLight("#ffffff", "#9aa391", 1.5);
  texture = panelTexture();
  ids: string[] = [];
  radius = 50;
  /** Outline the camera was last aimed at. Kept here so a new view always aims itself. */
  framed: Pt[] | null = null;
  private frame = 0;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.touchAction = "none";
    host.appendChild(this.renderer.domElement);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = new THREE.Color(COLORS.sky);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.15;
    this.scene.add(this.site, this.panels, this.things, this.sky, this.sun, this.sun.target);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.maxPolarAngle = Math.PI / 2.1;
    this.controls.addEventListener("change", this.draw);
  }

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

  look(height: number) {
    const d = this.radius / Math.sin((this.camera.fov * Math.PI) / 360) / Math.min(1, this.camera.aspect * 1.1);
    this.camera.position.set(-d * 0.42, height + d * 0.66, d * 0.62);
    this.controls.target.set(0, height * 0.6, 0);
    this.controls.minDistance = 8;
    this.controls.maxDistance = d * 3;
    this.controls.update();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.controls.dispose();
    for (const g of [this.site, this.panels, this.things]) clear(g);
    this.texture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export default function RoofScene(props: SceneProps) {
  const { outline, neighbours, lat, height, layout, obstacles, selected, month, hour, showShade, mode = "look", label } = props;
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const latest = useRef(props);
  useEffect(() => { latest.current = props; });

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
    let down: { x: number; y: number; thing: number | null } | null = null;
    const aim = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), w.camera);
    };
    const onRoof = (): Pt | null => {
      const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -latest.current.height), new THREE.Vector3());
      return p ? [p.x, -p.z] : null;
    };
    const press = (e: PointerEvent) => {
      aim(e);
      const hit = latest.current.onMove ? ray.intersectObjects(w.things.children, false)[0] : undefined;
      down = { x: e.clientX, y: e.clientY, thing: hit ? (hit.object.userData.index as number) : null };
      if (hit) { w.controls.enabled = false; latest.current.onSelect?.(down.thing); }
    };
    const move = (e: PointerEvent) => {
      if (down?.thing == null || Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return;
      aim(e);
      const p = onRoof();
      const mesh = w.things.children.find((c) => c.userData.index === down!.thing);
      if (p && mesh) { mesh.position.x = p[0]; mesh.position.z = -p[1]; mesh.userData.moved = p; w.draw(); }
    };
    const release = (e: PointerEvent) => {
      w.controls.enabled = true;
      const start = down;
      down = null;
      if (!start) return;
      const p = latest.current;
      if (start.thing != null) {
        const to = w.things.children.find((c) => c.userData.index === start.thing)?.userData.moved as Pt | undefined;
        if (to) p.onMove?.(start.thing, to[0], to[1]);
        return;
      }
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5 || e.target !== canvas) return;
      aim(e);
      if (p.mode === "place") { const at = onRoof(); if (at) p.onPlace?.(at[0], at[1]); return; }
      if (p.mode === "panel") {
        const hit = ray.intersectObjects(w.panels.children, false)[0];
        if (hit?.instanceId != null) p.onPanel?.(w.ids[hit.instanceId]);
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

  // Building, ground and neighbours.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.site);
    const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
    w.radius = Math.max(...outline.map(([x, y]) => Math.hypot(x, y)));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mat(COLORS.ground));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    w.scene.fog = new THREE.Fog(COLORS.sky, w.radius * 8, w.radius * 24 + 500);
    w.site.add(ground, prism(outline, height, mat(COLORS.wall), mat(COLORS.roof)));
    for (const n of neighbours ?? []) w.site.add(prism(n, NEIGHBOUR_HEIGHT, mat(COLORS.near), mat(COLORS.near)));
    if (w.framed !== outline) { w.framed = outline; w.resize(); w.look(height); }
    w.draw();
  }, [outline, neighbours, height]);

  // Panels.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.panels);
    w.ids = layout.panels.map((p) => p.id);
    if (layout.panels.length) {
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(PANEL_U, 0.05, PANEL_V),
        new THREE.MeshStandardMaterial({ map: w.texture, roughness: 0.35, metalness: 0.2 }), layout.panels.length);
      const t = new THREE.Object3D();
      const good = new THREE.Color(COLORS.panel), poor = new THREE.Color("#ef4444"), c = new THREE.Color();
      layout.panels.forEach((p, i) => {
        t.position.set(p.x, height + 0.14, -p.y);
        t.rotation.y = layout.angle;
        t.updateMatrix();
        m.setMatrixAt(i, t.matrix);
        m.setColorAt(i, showShade ? c.copy(good).lerp(poor, Math.min(p.shade / 0.2, 1)) : good);
      });
      m.castShadow = false;
      m.receiveShadow = true;
      w.panels.add(m);
    }
    w.draw();
  }, [layout, height, showShade]);

  // Things on the roof.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    clear(w.things);
    const angle = wallAngle(outline);
    obstacles.forEach((o, i) => {
      const h = Math.max(o.h, 0.12);
      const g = o.kind === "tank" ? new THREE.CylinderGeometry(0.5, 0.5, 1, 28) : new THREE.BoxGeometry(1, 1, 1);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: selected === i ? COLORS.selected : COLORS[o.kind], roughness: 0.6 }));
      m.scale.set(o.w, h, o.d);
      m.rotation.y = angle;
      m.position.set(o.x, height + h / 2, -o.y);
      m.castShadow = m.receiveShadow = true;
      m.userData.index = i;
      w.things.add(m);
    });
    w.draw();
  }, [obstacles, selected, height, outline]);

  // Sun position.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    const s = sunAt(lat, month, hour);
    w.sun.intensity = s ? 1.4 + 1.8 * s.up : 0;
    w.sky.intensity = s ? 1.9 : 0.8;
    if (s) {
      const d = w.radius * 3 + 100, r = w.radius * 1.3 + 20;
      w.sun.position.set(s.east * d, s.up * d, -s.north * d);
      Object.assign(w.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: d * 2 });
      w.sun.shadow.camera.updateProjectionMatrix();
    }
    w.draw();
  }, [lat, month, hour, outline]);

  return <div ref={host} role="img" aria-label={label} className="h-full w-full" style={{ cursor: mode === "look" ? "grab" : "crosshair" }} />;
}
