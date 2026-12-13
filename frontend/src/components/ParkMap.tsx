"use client";
import "maplibre-gl/dist/maplibre-gl.css";

import { Map as MLMap, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef } from "react";

import type { ParkPotential } from "@/lib/api";
import { num } from "@/lib/format";

setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
const STYLE = "https://tiles.openfreemap.org/styles/positron";

/** Johor with one bubble per industrial park, sized by the untapped solar on its real roofs. */
export default function ParkMap({ parks, onPick }: { parks: ParkPotential[]; onPick: (slug: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  useEffect(() => { pick.current = onPick; }, [onPick]);

  useEffect(() => {
    if (!el.current || parks.length === 0) return;
    const m = new MLMap({ container: el.current, style: STYLE, center: [103.6, 1.6], zoom: 8.5,
      attributionControl: { compact: true } });
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");
    const top = Math.max(...parks.map((p) => p.untapped_mwp), 0.1);
    const markers = parks.map((p) => {
      const size = 26 + 44 * Math.sqrt(p.untapped_mwp / top);
      const dot = document.createElement("button");
      dot.type = "button";
      dot.title = p.name;
      dot.setAttribute("aria-label", `${p.name}: ${num(p.untapped_mwp, 1)} MWp`);
      dot.className = "flex flex-col items-center";
      const bubble = document.createElement("span");
      bubble.style.width = bubble.style.height = `${size}px`;
      bubble.className = "grid place-items-center rounded-full bg-amber-500/80 text-[11px] font-semibold text-white ring-2 ring-white shadow-lg";
      bubble.textContent = num(p.untapped_mwp, 1);
      const label = document.createElement("span");
      label.className = "mt-1 max-w-24 rounded bg-white/90 px-1.5 py-0.5 text-center text-[11px] leading-tight font-medium text-slate-800 shadow";
      label.textContent = p.name.replace(/ Industrial (Area|Complex|Park|Estate)$/, "");
      dot.append(bubble, label);
      dot.addEventListener("click", () => pick.current(p.slug));
      return new Marker({ element: dot, anchor: "top", offset: [0, -size / 2] }).setLngLat([p.lng, p.lat]).addTo(m);
    });
    const lngs = parks.map((p) => p.lng), lats = parks.map((p) => p.lat);
    m.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
      { padding: { top: 60, bottom: 80, left: 80, right: 80 }, maxZoom: 11, duration: 0 });
    return () => { markers.forEach((k) => k.remove()); m.remove(); };
  }, [parks]);

  return <div ref={el} className="h-full w-full" />;
}
