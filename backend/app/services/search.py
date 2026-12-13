"""Find a roof from what someone types: a company name, a place, coordinates or a Google Maps link.

Places come from OpenStreetMap's free search (Nominatim). Its rules allow about one search a second
and ask for a name that says which app is asking, so searches are spaced out and remembered.
"""
import math
import re
import threading
import time
from functools import lru_cache
from urllib.parse import unquote, urljoin, urlparse

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Building
from . import roof as roof_service

USER_AGENT = "SuriaJohor/0.1 (Johor Innovation Challenge demo)"
NOMINATIM = "https://nominatim.openstreetmap.org/search"
# Johor, as south, north, west, east.
JOHOR = (1.2, 2.9, 102.4, 104.6)
SHORT_LINKS = {"maps.app.goo.gl", "goo.gl"}

# Most exact first: the place pin in a Google Maps link, then the map centre, then plain "lat, lng".
_PIN = re.compile(r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)")
_CENTRE = re.compile(r"@(-?\d+\.\d+),(-?\d+\.\d+)")
_PLAIN = re.compile(r"(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{2,3}\.\d+)")


def in_johor(lat: float, lng: float) -> bool:
    s, n, w, e = JOHOR
    return s <= lat <= n and w <= lng <= e


def point_in(text: str) -> tuple[float, float] | None:
    """Coordinates written in the text or in a full Google Maps link, if they are in Johor."""
    text = unquote(text)
    for pattern in (_PIN, _CENTRE, _PLAIN):
        # A link can hold several pins; the place itself is the last one.
        for m in reversed(list(pattern.finditer(text))):
            lat, lng = float(m.group(1)), float(m.group(2))
            if in_johor(lat, lng):
                return lat, lng
    return None


def is_short_link(text: str) -> bool:
    u = urlparse(text.strip())
    return u.scheme in ("http", "https") and u.hostname in SHORT_LINKS


def expand(url: str) -> str:
    """Where a short Google Maps link leads. Only the short-link servers are asked; the map page is not opened."""
    for _ in range(4):
        if not is_short_link(url):
            return url
        try:
            r = httpx.get(url, follow_redirects=False, timeout=6, headers={"User-Agent": USER_AGENT})
        except httpx.HTTPError:
            return url
        if not r.is_redirect:
            return url
        url = urljoin(url, r.headers.get("location", ""))
    return url


_lock = threading.Lock()
_last = 0.0


@lru_cache(maxsize=256)
def _places(q: str) -> tuple[tuple[str, float, float], ...]:
    global _last
    s, n, w, e = JOHOR
    with _lock:
        time.sleep(max(0.0, 1.0 - (time.monotonic() - _last)))
        try:
            r = httpx.get(NOMINATIM, timeout=8, headers={"User-Agent": USER_AGENT, "Accept-Language": "en"},
                          params={"q": q, "format": "jsonv2", "countrycodes": "my", "limit": 6,
                                  "viewbox": f"{w},{n},{e},{s}", "bounded": 1})
            r.raise_for_status()
            rows = r.json()
        finally:
            _last = time.monotonic()
    return tuple((d.get("display_name", ""), float(d["lat"]), float(d["lon"])) for d in rows)


# OpenStreetMap writes some road names in short form, e.g. "Persiaran SAC" for Senai Airport City.
SHORT_NAMES = {"senai airport city": "sac"}
# Named public buildings inside the parks. They are listed after factories, never hidden.
PUBLIC_WORDS = ("balai polis", "masjid", "surau", "stadium", "sekolah", "terminal bas", "pasar", "kompleks",
                "menara", "hospital", "klinik", "gereja", "kuil", "dewan", "majlis", "balai bomba", "police")


def places(q: str) -> list[tuple[str, float, float]]:
    """Up to six places in Johor matching the words, or none if the search service can't be reached."""
    q = q.strip().lower()
    try:
        rows = list(_places(q))
        short = q
        for long_name, short_name in SHORT_NAMES.items():
            short = short.replace(long_name, short_name)
        if short != q:
            rows += [r for r in _places(short) if r not in rows]
        return rows
    except (httpx.HTTPError, ValueError, KeyError):
        return []


def is_public(name: str | None) -> bool:
    n = (name or "").lower()
    return any(w in n for w in PUBLIC_WORDS)


def _metres(lat: float, lng: float, ring: list[list[float]]) -> list[tuple[float, float]]:
    k = 111_320 * math.cos(math.radians(lat))
    return [((x - lng) * k, (y - lat) * 110_574) for x, y in ring]


def _distance(ring: list[tuple[float, float]]) -> float:
    """Metres from (0, 0) to the outline; 0 if inside it."""
    hit, best = False, math.inf
    for i, (x1, y1) in enumerate(ring):
        x2, y2 = ring[i - 1]
        if (y1 > 0) != (y2 > 0) and 0 < (x2 - x1) * (0 - y1) / (y2 - y1) + x1:
            hit = not hit
        dx, dy = x2 - x1, y2 - y1
        t = max(0.0, min(1.0, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy))) if dx or dy else 0.0
        best = min(best, math.hypot(x1 + t * dx, y1 + t * dy))
    return 0.0 if hit else best


def building_at(db: Session, lat: float, lng: float, reach_m: float = 80) -> Building | None:
    """The roof under a point, or the nearest one within reach. Homes and storage tanks are left out."""
    d = 0.004  # about 440 m, enough for the largest factory around the point
    rows = db.scalars(select(Building).where(Building.lat.between(lat - d, lat + d),
                                             Building.lng.between(lng - d, lng + d),
                                             Building.footprint.isnot(None))).all()
    best, gap = None, reach_m
    for b in rows:
        if roof_service.not_a_business(b.source_ref, b.footprint) or len(b.footprint) < 3:
            continue
        g = _distance(_metres(lat, lng, b.footprint))
        if g <= gap:
            best, gap = b, g
            if g == 0:
                break
    return best


def named(db: Session, q: str, limit: int = 8) -> list[Building]:
    """Roofs whose name contains the words, homes and storage tanks left out."""
    like = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
    rows = db.scalars(select(Building).where(Building.name.ilike(like, escape="\\")).order_by(Building.name).limit(limit * 3))
    rows = [b for b in rows if not roof_service.not_a_business(b.source_ref, b.footprint)][:limit]
    return sorted(rows, key=lambda b: is_public(b.name))  # stable: factories first, then public buildings
