# SuriaJohor ☀

**AI roof scans, solar savings reports and a local installer marketplace for SMEs in Johor's industrial parks.**
Johor Innovation Challenge · Problem Statement 2: Renewable Energy Adoption Pathway.

> How might we help increase renewable energy adoption amongst businesses in Johor?

SuriaJohor answers the three blockers in the brief:

| Blocker in the brief | What SuriaJohor does |
|---|---|
| "Each business has to work out which option suits them" | Compares **cash, loan, zero-upfront lease, self-use solar and TNB green electricity** for the owner's own goal, and says what stops each one and who must fix it |
| "Policies keep updating" | A dated policy register (`backend/app/services/policy.py`) with sources. When a rule changes, older reports show a warning |
| "Financing has to be lined up before anyone commits" | Finds the loan length where the saving covers the instalment, and gives a document checklist for the bank |

The **3D roof designer** draws any of the 424 real roofs from its outline, fills it with panels, keeps clear of
tanks and skylights, models the shade, and holds the system to the official Solar ATAP limit. It tries both panel
directions and many grid starts and keeps the one that fits the most panels. Owners can pick the
panel type and direction, set the roof slope, add trees and keep-out areas, measure, play the sun through the day and
save a picture. They can also place the panels themselves: clear the roof, paint panels on or off with a brush, or drag
a box to fill an area, and the savings are worked out from exactly those panels.

The **map search** finds a roof by company name, road or place (free OpenStreetMap search), coordinates, or a link
copied from Google Maps, and switches to the right industrial park. The same search box is on the home page. Roads and land use around the roof are real OpenStreetMap data; walls, doors and
colours are only for looks.

**Your neighbours**: each roof card shows how the roof ranks in its park for solar size, and the factory roofs within
1 km of it: how much solar they could hold together, how many already have solar, and how many have checked their roof
on SuriaJohor.

The **untapped solar** page (`/dashboard`) shows Johor's untapped solar on real roofs, park by park: a bubble map,
a ranked list with MWp, RM saving and CO₂ for each park, and what has happened on SuriaJohor from roof to signed
project. Click a park to open it on the map. "Where projects are now" counts projects at each step, so you can see
where they get stuck, for example waiting for ATAP approval.

**Track my project**: after a quote request, the SME's report shows an 8-step tracker, like a parcel tracker:
quote requested → site survey → final proposal → contract signed → ATAP submitted → ATAP approved → installing →
switched on. The installer moves the project on from their page (`/installer`), with an optional note, and each step
keeps its date. The SME's view never shows contact details. Older quote requests (new/contacted/quoted/won/lost) are
moved to the nearest step once, when the backend starts.

**Park group buying**: factories in the same park join one group quote from their report. Installers see the group's
roof sizes (never names or contacts) and send one price per kWp for all of them. A factory that accepts a price sends
that installer a normal quote request, which then shows in Track my project. The saving shown is honest: it uses the
same price bands as every report, so a bigger total order falls into a cheaper band (for example RM2,600/kWp alone
for a 150 kWp roof, RM2,300/kWp as part of a 450 kWp group). Roofs already over 1 MWp gain nothing from the band.
For the demo, `python -m scripts.demo_group` adds 4 small sample factories to the Senai Airport City group (marked
as samples; running it again adds nothing).

## What's inside

```
frontend/   Next.js 16 + Tailwind + MapLibre (free OpenFreeMap basemap) — EN / BM / 中文
backend/    FastAPI + SQLAlchemy (SQLite locally, Supabase Postgres in production)
  app/services/savings.py      Solar savings engine (plain maths, unit-tested)
  app/services/pathways.py     Which option suits this business, and what must happen first
  app/services/policy.py       Dated policy register with sources
  app/services/roof.py         Roof potential: Google Solar API → footprint fallback
  app/services/bill_reader.py  Claude reads TNB bill photos/PDFs (structured output)
  app/services/pvgis.py        Solar yield per location from PVGIS (free)
  app/services/usage_guard.py  Hard daily cap on paid APIs
  app/tariffs.py               All tariff / cost assumptions with sources
  ../frontend/src/lib/roof.ts  Panel layout and shade for any roof shape (plain maths, unit-tested)
  ../frontend/src/lib/scenery.ts  Sky, ground, buildings and objects for the 3D view (all painted in code)
  scripts/seed.py              Loads parks, 618 real OpenStreetMap outlines (134 homes and 60 storage tanks are hidden), installers, demo users
```

```
Browser ──► Next.js frontend ──► FastAPI backend ──► Database (SQLite / Supabase Postgres)
                                     ├─► Google Solar API   (roof scan, daily-capped, cached per roof)
                                     ├─► Claude API         (bill reading)
                                     └─► PVGIS              (solar yield, cached per area)
```

Live API documentation: **http://localhost:8000/docs** (auto-generated by FastAPI).

## Run it locally

Backend (Python 3.12):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python -m scripts.seed --reset --demo-activity 30
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

> On this Windows machine, App Control blocks SQLAlchemy's compiled extensions. If `import sqlalchemy`
> fails with "An Application Control policy has blocked this file", reinstall it as pure Python:
> `set DISABLE_SQLALCHEMY_CEXT=1` then `.venv\Scripts\python -m pip install --force-reinstall --no-deps --no-binary sqlalchemy sqlalchemy==2.1.9`

Frontend (Node 20+):

```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Open http://localhost:3000.

### Demo accounts

Created by the seed script; the password is `SEED_DEMO_PASSWORD` in `backend/.env.example`.

| Role | Email | Sees |
|---|---|---|
| SME | sme@demo.suriajohor.my | Map, reports |
| Installer | installer@demo.suriajohor.my | Group prices for park groups, and quote requests moved on step by step to switch-on |
| Government | gov@demo.suriajohor.my | Untapped solar page; can re-scan roofs |

## Turning on the real services (all inside free allowances)

Every key is optional. Without it, that feature falls back to a safe offline mode.

| Key in `backend/.env` | Turns on | Cost protection |
|---|---|---|
| `ANTHROPIC_API_KEY` | AI bill reading (otherwise a labelled sample bill) | `CLAUDE_DAILY_CAP` (default 60/day) + prepaid credit; set a monthly limit and turn auto-reload off in the Claude Console |
| `GOOGLE_MAPS_API_KEY` | Google Solar API roof scans (otherwise outline estimates) | `GOOGLE_SOLAR_DAILY_CAP` (default 250/day) + Google quota at 300/day + each roof scanned once |
| `DATABASE_URL` | Supabase Postgres instead of local SQLite | Supabase free plan, no card |

## How the savings are calculated

See `backend/app/services/savings.py` and the "How we calculated this" section on each report.
In short: PVGIS monthly yield for the exact location, spread over daylight hours, against the
business's load (bill kWh spread over its operating hours) for a typical weekday and weekend in
every month. Solar used on site saves the full RP4 tariff (energy + capacity + network + AFA +
1.6% KWTBB); surplus is credited at the average SMP under Solar ATAP, same month only. The system
is sized for at least 70% self-use, then the best 25-year NPV is chosen. The inverter never exceeds the
business's average maximum demand or 1,000 kW, and export credit stops after 10 years (Solar ATAP guideline,
paragraphs 4.1, 8.3-8.5 and 14). If the bill shows no maximum demand, it is estimated and marked.

Assumed, not measured: building heights, 55% direct sunlight for shade, prices per kWp, loan and lease terms.

The bill model reproduces a real Aug 2026 TNB medium-voltage bill (RM90,517.60) within 1%
(`backend/tests/test_savings.py`). Run the tests with `.venv\Scripts\python -m pytest` in `backend`, and
`npm test` in `frontend`.

## Data and licences

- Building outlines © OpenStreetMap contributors, ODbL. Basemap: OpenFreeMap.
- Solar yield: PVGIS © European Union (JRC).
- Installers in the seed data are **fictional samples**, clearly labelled, until real installers sign up.
