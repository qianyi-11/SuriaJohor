"use client";
// The real outline of a roof in metres, plus the real buildings around it.
import { useEffect, useMemo, useState } from "react";

import { api, type Building } from "./api";
import { centre, toMetres, type Pt } from "./roof";

const NEAR_M = 260;

export function useSite(building: Building): { outline: Pt[]; neighbours: Pt[][] } | null {
  const [neighbours, setNeighbours] = useState<Pt[][]>([]);
  const site = useMemo(() => {
    const ring = building.footprint;
    if (!ring || ring.length < 4) return null;
    const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
    const origin = centre(closed ? ring.slice(0, -1) : ring);
    return { origin, outline: toMetres(ring) };
  }, [building]);

  useEffect(() => {
    if (!site || !building.park_id) return;
    let live = true;
    // Neighbours are only for context, so the page works without them.
    api.parks()
      .then((parks) => parks.find((p) => p.id === building.park_id))
      .then((park) => (park ? fetch(api.parkGeojsonUrl(park.slug)).then((r) => r.json()) : { features: [] }))
      .then((g: { features: { id: number; geometry: { coordinates: Pt[][] } }[] }) => {
        if (!live) return;
        setNeighbours(g.features.filter((f) => f.id !== building.id)
          .map((f) => toMetres(f.geometry.coordinates[0], site.origin))
          .filter((p) => Math.hypot(...centre(p)) < NEAR_M));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [site, building.id, building.park_id]);

  return useMemo(() => (site ? { outline: site.outline, neighbours } : null), [site, neighbours]);
}
