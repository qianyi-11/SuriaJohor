"""Monthly solar yield from PVGIS (EU Joint Research Centre) - free, no API key.

Results are cached on disk by ~5 km grid cell, so each area is fetched once.
If PVGIS is unreachable, a stored Senai profile is used so demos never break.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

import httpx

from ..config import get_settings

log = logging.getLogger(__name__)
CACHE_FILE = Path(__file__).resolve().parents[2] / "data" / "pvgis_cache.json"

# PVGIS v5.3 (ERA5) for Senai, Johor (1.63 N, 103.65 E), 1 kWp, 10 deg tilt, 14% loss.
FALLBACK = {
    "monthly_kwh_per_kwp": [117.5, 119.5, 125.6, 110.8, 104.0, 94.1, 102.5, 110.9, 113.7, 116.5, 99.0, 102.0],
    "annual_kwh_per_kwp": 1316.2,
    "source": "PVGIS v5.3 ERA5 (stored profile for Senai)",
}


def _key(lat: float, lng: float) -> str:
    return f"{round(lat * 20) / 20:.2f},{round(lng * 20) / 20:.2f}"


def _load_cache() -> dict:
    if CACHE_FILE.exists():
        try:
            return json.loads(CACHE_FILE.read_text())
        except json.JSONDecodeError:
            return {}
    return {}


_failed: set[str] = set()  # cells that failed this run - don't wait on PVGIS again
_memory: dict[str, dict] = {}  # used when the cache file can't be written


def monthly_yield(lat: float, lng: float) -> dict:
    cache = _load_cache() | _memory
    key = _key(lat, lng)
    if key in cache:
        return cache[key]
    if key in _failed:
        return FALLBACK
    url = f"{get_settings().pvgis_base_url}/PVcalc"
    params = {"lat": lat, "lon": lng, "peakpower": 1, "loss": 14, "angle": 10, "aspect": 0,
              "outputformat": "json"}
    try:
        r = httpx.get(url, params=params, timeout=15)
        r.raise_for_status()
        d = r.json()
        monthly = [round(m["E_m"], 1) for m in d["outputs"]["monthly"]["fixed"]]
        result = {
            "monthly_kwh_per_kwp": monthly,
            "annual_kwh_per_kwp": round(d["outputs"]["totals"]["fixed"]["E_y"], 1),
            "source": f"PVGIS v5.3 {d['inputs']['meteo_data']['radiation_db']}",
        }
    except (httpx.HTTPError, KeyError, ValueError) as e:
        log.warning("PVGIS unavailable (%s); using stored profile", e)
        _failed.add(key)
        return FALLBACK
    cache[key] = result
    _memory[key] = result
    try:
        CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
        CACHE_FILE.write_text(json.dumps(cache, indent=1))
    except OSError:
        pass  # read-only disk (e.g. Vercel): keep it in memory for this server's life
    return result
