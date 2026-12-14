<p align="left">
  <img src="frontend/public/logo.png" alt="SuriaJohor logo" width="96" />
</p>

# SuriaJohor · Product Datasheet

**A free web app that turns any Johor factory roof into a solar plan, a price and an installer, in minutes.**

```
┌──────────────────────────────────────────────────────────────────────┐
│  MODEL        SuriaJohor                                             │
│  TYPE         Web app · no install · no sign-up for factory owners   │
│  RATED FOR    SMEs in Johor's industrial parks                       │
│  LANGUAGES    English · Bahasa Melayu · 中文                         │
│  STATUS       ● Live at suria-johor.vercel.app                       │
│  BUILT FOR    Johor Innovation Challenge 2026 · Problem Statement 2  │
└──────────────────────────────────────────────────────────────────────┘
```

## ▶ Demo video

### [Watch the 3-minute demo](https://www.youtube.com/watch?v=REPLACE_ME) · [Open the live app](https://suria-johor.vercel.app)

![The SuriaJohor 3D roof designer](docs/images/design.png)

---

## ⚠️ Problem statement

> **Problem Statement 2 · Renewable Energy Adoption Pathway**
> *Focus area: Green Economy & Renewable Energy*
>
> **Context.** Malaysia has set a target of 70% renewable energy capacity by 2050, and reaching it takes both government efforts and business adoption. In Johor, new industries are arriving and electricity demand is growing with them. Businesses already operating here have a range of renewable options, but each has to work out which one suits them. Policies keep updating, and financing has to be lined up before anyone commits. These challenges slow Johor's progress toward the national target.
>
> **Opportunity.** *How might we help increase renewable energy adoption amongst businesses in Johor?*

### The three challenges, and how SuriaJohor answers each

| Challenge in the problem statement | What it means for one factory owner | What SuriaJohor does |
|---|---|---|
| 🔀 **"Each has to work out which one suits them"** | Cash, loan, zero-upfront lease, self-use only (SELCO) or TNB's green tariff (GET)? Each has its own conditions. | Compares **all five** for the owner's own bill, roof and goal, ranks them, and lists **what must be true first and who must do it**. |
| 📜 **"Policies keep updating"** | Net metering closed in 2025 and Solar ATAP replaced it. The 60% green tax allowance (GITA) needs payment by **31 Dec 2026**, and solar on its own is proposed to lose it in 2027. | A **dated policy register** with sources. Every report uses the latest rules, warns about deadlines, and **flags older reports** when a rule changes. |
| 🏦 **"Financing has to be lined up before anyone commits"** | Will the saving cover the loan? What will the bank ask for? | Shows the **loan length where the saving covers the instalment**, a **bank document checklist**, a zero-upfront option, and a **park group quote** that lowers the price for small factories. |

### How big the gap is in Johor

We mapped every factory roof in four of Johor's industrial parks:

| What we measured | Result |
|---|---|
| Factory roofs we mapped in 4 industrial parks | **424** |
| Roofs marked as having solar (OpenStreetMap) | **0** |
| Solar those roofs could hold | **241 MWp** |
| Electricity cost they could save | **RM176.5 million a year** |
| CO₂ they could avoid | **239,737 tonnes a year** |

```mermaid
xychart-beta
    title "Untapped rooftop solar per park (MWp)"
    x-axis ["Pasir Gudang", "Senai Airport City", "Tanjung Langsat", "Senai 3 & 4"]
    y-axis "MWp" 0 --> 110
    bar [101.1, 86.0, 40.7, 13.3]
```

### Two more things we found

- 🧩 **No one joins the pieces up.** SEDA, TNB, the Energy Commission, the tax office and the banks each hold one piece of the answer, but nobody puts them together for one factory.
- 🚧 **Hidden caps.** Solar ATAP limits a system to the factory's maximum demand (and 1 MW AC). Owners usually find out only when a quote comes back. SuriaJohor shows it on the first report.

The result: owners wait, and keep overpaying TNB. Every roof that stays empty slows Johor down on the way to the national 70% target.

---

## 🔧 What it does

**Input:** a roof and a TNB bill. **Output:** a full solar plan and a tracked installation.

| Input | → | Output |
|---|:---:|---|
| Click a roof on the map, or paste a Google Maps link | → | Roof size, solar potential, rank in the park |
| Upload a TNB bill photo or PDF | → | Tariff, kWh and maximum demand, read by AI |
| Pick a goal: save most, pay nothing upfront, or go green fast | → | Best system size, saving, payback, CO₂ |
| Draw on the roof in 3D | → | Exact panel layout, shade loss, report updated |
| Say if you own or rent, and your cash budget | → | Every way to pay, with what must happen first and who does it |
| Request a quote | → | Matched SEDA-registered installers, and a step-by-step tracker |

### The full loop

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Roof: open the map
    Roof --> Bill: click my roof
    Bill --> Report: AI reads the bill
    Report --> Design3D: change the design
    Design3D --> Report: update my report
    Report --> Quote: request a quote
    Report --> Group: join the park group
    Group --> Quote: accept a group price
    Quote --> Tracker
    state Tracker {
        direction LR
        Requested --> Survey
        Survey --> Proposal
        Proposal --> Signed
        Signed --> ATAP_submitted
        ATAP_submitted --> ATAP_approved
        ATAP_approved --> Installing
        Installing --> Switched_on
    }
    Tracker --> [*]
```

---

## 📋 Component list

| | Component | What it gives the owner |
|---|---|---|
| 🗺️ | **Solar map** | 424 real factory roofs, coloured by potential. Search by company, road or Google Maps link. |
| 🏘️ | **Neighbours card** | Your roof's rank in the park, and the solar within 1 km of you. |
| 🧾 | **AI bill reader** | Claude reads the TNB bill, so nothing is typed by hand. |
| 📊 | **Solar report** | Size, monthly saving, payback, CO₂, and the Solar ATAP limit spelled out. |
| 🧊 | **3D roof designer** | Real roof outline. Panels, tanks, air-con units, skylights, trees, shade through the day, real wall lengths, save as picture. |
| 💳 | **Ways to pay** | Cash, loan, lease, self-use and TNB green tariff, ranked for your goal. |
| 🏦 | **Loan check** | Loan lengths where the saving covers the instalment, and the bank's document list. |
| 📈 | **Money-back chart** | The year each option pays for itself. |
| 🌱 | **ESG card** | CO₂, clean MWh and solar share, ready for customer reports. |
| 🤝 | **Park group quote** | Neighbours order together and fall into a cheaper price band. |
| 🔧 | **Installer match** | SEDA-registered installers scored on facts, not ads. |
| 📍 | **Project tracker** | 8 steps from quote to switch-on, updated by the installer. |
| 📂 | **My reports** | Your reports and quotes, kept in your browser. No account. |
| 🏛️ | **Untapped solar** | The state's view: solar waiting per park, and where projects get stuck. |

![A SuriaJohor solar report with the project tracker](docs/images/report.png)

---

## 🔀 Operating modes

Switch with **View as** at the top right of the live app. One click, no password.

| Mode | Who | Can do |
|---|---|---|
| 🏭 **Factory owner** | SME owner or manager | Everything in the component list. Default mode. |
| 🔧 **Installer** | Solar company | See leads, move each project to its next step, send a price to a park group. |
| 🏛️ **Government** | State officer | See untapped solar per park and where projects stall. |

![Johor's untapped solar page](docs/images/dashboard.png)

---

## 💳 Ways to pay, on one chart

Every report ranks five options. For the sample steel workshop on the live site, they fall like this:

```mermaid
quadrantChart
    title Upfront cash vs. 25-year gain (sample steel workshop)
    x-axis "Low upfront cash" --> "High upfront cash"
    y-axis "Low 25-year gain" --> "High 25-year gain"
    quadrant-1 "Pay first, gain most"
    quadrant-2 "Best of both"
    quadrant-3 "Easy start, small gain"
    quadrant-4 "Avoid"
    "Bank loan": [0.1, 0.85]
    "Cash": [0.9, 0.95]
    "Self-use only": [0.9, 0.8]
    "Zero-upfront lease": [0.1, 0.3]
    "TNB green tariff": [0.05, 0.05]
```

<sub>Positions are approximate, read from that report. The green tariff costs a little each year but needs no panels at all.</sub>

---

## 🔌 Wiring diagram

```mermaid
flowchart TB
    user(["👤 Owner · Installer · Officer"])
    subgraph vercel1["Vercel"]
        web["Website<br/>Next.js 16 · React 19 · Tailwind 4<br/>MapLibre map · Three.js 3D"]
    end
    subgraph vercel2["Vercel · Tokyo"]
        api["API · FastAPI · Python 3.12"]
        eng["Savings engine"]
        pay["Ways-to-pay checks"]
        pol["Policy register"]
    end
    db[("Supabase Postgres")]
    claude["Claude API"]
    pvgis["PVGIS sunlight"]
    osm["OpenStreetMap roofs<br/>OpenFreeMap basemap"]

    user --> web --> api
    api --- eng & pay & pol
    api --> db
    api -- "TNB bill" --> claude
    api -- "roof location" --> pvgis
    web --> osm
```

---

## 📐 Performance and test results

| Test | Result |
|---|---|
| Bill model vs. a real Aug 2026 TNB medium-voltage bill (RM90,517.60) | within **1%** |
| AI bill reading on a test bill | tariff, kWh, maximum demand, total and fuel adjustment read **exactly** |
| Backend tests (pytest) | **57 passing** |
| Frontend tests, TypeScript, ESLint, production build | **16 passing**, all clean |
| Automatic checks | GitHub Actions on every pull request |
| Sample report: steel workshop, 245 kWp | **RM13,327 / month** saved, **3.7-year** payback, **245 t** CO₂ a year |

---

## 🌡️ Operating conditions and limits

Honest about what is real and what is assumed:

| ✅ Real | ⚙️ Assumed (and shown on every report) | 🧪 Sample (and labelled) |
|---|---|---|
| Roof outlines and roads (OpenStreetMap) | Building heights | Projects on the tracker |
| Sunlight per spot (PVGIS) | Price per kWp, loan and lease terms | "Sample Installer A to F" |
| TNB RP4 tariffs, Solar ATAP, GITA, SELCO, GET rules | Maximum demand, if the bill doesn't show it | Group quote neighbours |
| Real installers from SEDA's 2026 register | Roof size from the outline (not a site visit) | |

- Quote requests are saved in SuriaJohor only. **Real installers are not contacted** in this prototype.
- Contact details go only to the installer a factory picks. Group quotes show roof sizes, never names.
- Hosting and database run on free plans. AI bill reading is capped at 60 a day.

---

## 📜 Compliance: the rules inside

Every rule is dated and sourced in [`backend/app/services/policy.py`](backend/app/services/policy.py), and shown on the **Policies** page. When a rule changes, older reports get a warning.

| Rule | Authority | What the app does with it |
|---|---|---|
| Solar ATAP | Energy Commission / SEDA | Caps system size at maximum demand (up to 1 MW AC), credits exports at SMP for 10 years |
| GITA | MGTC / Ministry of Finance | Warns about the 31 Dec 2026 payment deadline |
| SELCO | Energy Commission | Self-use-only option |
| Green Electricity Tariff (GET) | TNB | No-panel green option |
| RP4 business tariff | Energy Commission / TNB | Bill and saving maths |
| GTFS | MGTC / CGC / banks | Green loan guarantee note |

---

## 🧰 Installation

<details>
<summary><b>Run it on your own computer</b></summary>

**API** (Python 3.12):
```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python -m scripts.seed --reset --demo-activity 30
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

**Website** (Node 20+):
```powershell
cd frontend
npm install
copy .env.example .env.local
npm run dev
```

Open http://localhost:3000. API docs: http://localhost:8000/docs.

| Optional key (`backend/.env`) | Turns on |
|---|---|
| `ANTHROPIC_API_KEY` | AI bill reading (`CLAUDE_DAILY_CAP`, default 60 a day) |
| `GOOGLE_MAPS_API_KEY` | Google Solar API roof scans (`GOOGLE_SOLAR_DAILY_CAP`) |
| `DATABASE_URL` | Supabase Postgres instead of SQLite |
| `DEMO_LOGIN` | One-click View as switch (on unless `false`) |

Tests: `.venv\Scripts\python -m pytest` in `backend`, `npm test` in `frontend`.
Deploy: [`docs/deploy-vercel.md`](docs/deploy-vercel.md) · [`docs/supabase-setup.md`](docs/supabase-setup.md).

Windows: if App Control blocks SQLAlchemy, run `set DISABLE_SQLALCHEMY_CEXT=1`, then `.venv\Scripts\python -m pip install --force-reinstall --no-deps --no-binary sqlalchemy sqlalchemy==2.1.9`.
</details>

---

## 🔄 Planned upgrades

- [ ] Real installers receive and update their own leads
- [ ] More Johor industrial parks
- [ ] Exact roof scans from the Google Solar API
- [ ] Bank partners for pre-approved green loans
- [ ] WhatsApp alerts when a project moves on

---

## 🏷️ Manufacturer

| Name | Role |
|---|---|
| **Lee Qian Yi** | Full-stack Developer |
| **Lee Le Xuan** | UI/UX & Product Designer |
| **Cheong Zhi Qi** | Business Analyst |

<sub>Roof outlines © OpenStreetMap contributors (ODbL) · Basemap: OpenFreeMap · Solar yield: PVGIS © European Union (JRC) · Tariffs and rules from TNB, the Energy Commission, SEDA and MGTC, checked December 2026 · Installer facts from SEDA's 2026 register and each company's own website or news.</sub>
