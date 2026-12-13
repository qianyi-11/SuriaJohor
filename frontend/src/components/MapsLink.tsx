"use client";
import type { Building } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { pointOnRoof } from "@/lib/roof";

/** Opens the building's position in Google Maps, so people can check which building it is. */
export function MapsLink({ building, className = "" }: { building: Pick<Building, "lat" | "lng" | "footprint">; className?: string }) {
  const { t } = useI18n();
  const [lng, lat] = pointOnRoof([building.lng, building.lat], building.footprint ?? []);
  return (
    <a href={`https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`} target="_blank" rel="noreferrer"
      className={`text-sm text-sky-700 underline hover:text-sky-900 print:hidden ${className}`}>{t("open_maps")} ↗</a>
  );
}
