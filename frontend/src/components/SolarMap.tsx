"use client";
import "maplibre-gl/dist/maplibre-gl.css";

import { Map as MLMap, NavigationControl, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from "maplibre-gl";
import { useEffect, useRef } from "react";

import { api, type Park } from "@/lib/api";

// Served from public/ (copied there by scripts/copy-maplibre-worker.mjs on install).
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

// Free street basemap (no key): OpenFreeMap, built on OpenStreetMap data.
const STYLE = "https://tiles.openfreemap.org/styles/positron";

export const SCORE_COLORS: Record<string, string> = {
  high: "#059669",
  medium: "#f59e0b",
  low: "#ef4444",
  existing: "#2563eb",
  unknown: "#94a3b8",
};

interface Props {
  park: Park;
  selectedId: number | null;
  onSelect: (buildingId: number) => void;
  /** Move the map here, for example to a search result. A new object moves it again. */
  focus?: { lat: number; lng: number } | null;
}

export default function SolarMap({ park, selectedId, onSelect, focus }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; }, [onSelect]);

  useEffect(() => {
    if (!el.current) return;
    const m = new MLMap({
      container: el.current,
      style: STYLE,
      center: [park.lng, park.lat],
      zoom: 15,
      attributionControl: { compact: false },
    });
    map.current = m;
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");

    m.on("load", () => {
      m.addSource("roofs", { type: "geojson", data: api.parkGeojsonUrl(park.slug), promoteId: "id",
        attribution: "Roofs © OpenStreetMap contributors · SuriaJohor" });
      m.addLayer({
        id: "roofs-fill", type: "fill", source: "roofs", filter: ["!", ["get", "hidden"]],
        paint: {
          "fill-color": ["match", ["get", "score"],
            "high", SCORE_COLORS.high, "medium", SCORE_COLORS.medium, "low", SCORE_COLORS.low,
            "existing", SCORE_COLORS.existing, SCORE_COLORS.unknown],
          "fill-opacity": ["case", ["boolean", ["feature-state", "selected"], false], 0.95, 0.6],
        },
      });
      m.addLayer({
        id: "roofs-line", type: "line", source: "roofs", filter: ["!", ["get", "hidden"]],
        paint: {
          "line-color": ["case", ["boolean", ["feature-state", "selected"], false], "#0f172a", "#ffffff"],
          "line-width": ["case", ["boolean", ["feature-state", "selected"], false], 3, 0.8],
        },
      });
      const [s, w, n, e] = park.bbox;
      m.fitBounds([[w, s], [e, n]], { padding: 30, duration: 0 });
    });
    m.on("click", "roofs-fill", (ev: MapLayerMouseEvent) => {
      const f = ev.features?.[0];
      if (f?.id != null) onSelectRef.current(Number(f.id));
    });
    m.on("mouseenter", "roofs-fill", () => { m.getCanvas().style.cursor = "pointer"; });
    m.on("mouseleave", "roofs-fill", () => { m.getCanvas().style.cursor = ""; });
    return () => { m.remove(); map.current = null; };
  }, [park]);

  // Fly to a search result, once the map is ready.
  useEffect(() => {
    const m = map.current;
    if (!m || !focus) return;
    const fly = () => m.flyTo({ center: [focus.lng, focus.lat], zoom: Math.max(m.getZoom(), 17), duration: 900 });
    if (m.loaded()) fly(); else m.once("load", fly);
    return () => { m.off("load", fly); };
  }, [focus]);

  // Highlight the selected roof.
  const prevSelected = useRef<number | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => {
      if (!m.getSource("roofs")) return;
      if (prevSelected.current != null) m.setFeatureState({ source: "roofs", id: prevSelected.current }, { selected: false });
      if (selectedId != null) m.setFeatureState({ source: "roofs", id: selectedId }, { selected: true });
      prevSelected.current = selectedId;
    };
    if (m.isStyleLoaded() && (m.getSource("roofs") as GeoJSONSource | undefined)) apply();
    else m.once("idle", apply);
  }, [selectedId]);

  return <div ref={el} className="h-full w-full" />;
}
