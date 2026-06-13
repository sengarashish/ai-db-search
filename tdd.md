# NutriPlan — Technical Design Document

**Status:** Implemented · **Last updated:** 2026-06-12

---

## 1. Overview

NutriPlan is a local-first web application that helps a user build a balanced
daily nutrition plan and analyze individual foods. It provides three core
capabilities:

1. **Plan calculator** — derive daily energy and macronutrient targets from a
   user's biometric details and goal.
2. **Food analyzer** — look up nutrition for a food (from a local database or the
   public Open Food Facts API), scale it by amount, and recommend complementary
   foods that fill nutritional gaps.
3. **History** — persist and revisit saved plans.

The app is intentionally dependency-light (one runtime dependency, Express) and
runs entirely on the local machine with a file-based SQLite database.

---

## 2. Goals & Non-Goals

### Goals
- Compute scientifically grounded nutrition targets (BMR/TDEE/macros/BMI/water).
- Support both metric and US/imperial measurement systems.
- Expand the food catalog via a **free, key-less** external API that also
  provides product images.
- Persist user-saved plans locally.
- Deliver a polished, responsive UI with light/dark theming and no build step.

### Non-Goals
- User accounts, authentication, or multi-device sync.
- Medical-grade accuracy or clinical advice (estimates only).
- Meal logging / daily intake tracking against targets (future work).
- Mobile native apps.

---

## 3. Architecture

```
┌─────────────────────────────────────────────────────────┐
│                       Browser (SPA)                       │
│   public/index.html · styles.css · app.js (vanilla JS)   │
│   - tab nav, theme & unit toggles, unit conversion       │
│   - fetch() calls to the REST API                        │
└───────────────┬─────────────────────────────────────────┘
                │ HTTP (JSON)
┌───────────────▼─────────────────────────────────────────┐
│                  Node.js + Express (server.js)           │
│   REST API · static file serving · input validation      │
│   ┌───────────────┐   ┌──────────────────────────────┐   │
│   │ nutrition.js  │   │  Open Food Facts (fetch)     │   │
│   │ pure math +   │   │  external food search + img  │   │
│   │ supplements   │   └──────────────────────────────┘   │
│   └───────────────┘                                       │
│   ┌───────────────────────────────────────────────────┐  │
│   │ db.js — node:sqlite (DatabaseSync)                │  │
│   └───────────────────────────────────────────────────┘  │
└───────────────┬─────────────────────────────────────────┘
                │
        ┌───────▼────────┐
        │  nutrition.db  │  (SQLite file, project root)
        └────────────────┘
```

### Component responsibilities

| File | Responsibility |
|------|----------------|
| `server.js` | Express app, REST endpoints, request validation, Open Food Facts proxy, static hosting |
| `nutrition.js` | Pure functions: BMR, TDEE, BMI, macro split, water, supplement suggestions. No I/O |
| `db.js` | SQLite connection, schema creation (idempotent), one-time food seed |
| `public/*` | Single-page frontend; no framework, no bundler |

**Design principle:** the server stays metric internally; the client owns all
unit conversion and presentation. `nutrition.js` is pure and side-effect free,
making it trivially testable and reusable.

---

## 4. Technology Choices

| Concern | Choice | Rationale |
|---------|--------|-----------|
| Runtime | Node.js ≥ 22.5 | Ships `node:sqlite` built in |
| Storage | `node:sqlite` (`DatabaseSync`) | No native build step, synchronous API fits simple request handlers |
| Web framework | Express 4 | Minimal, ubiquitous, well understood |
| Frontend | Vanilla HTML/CSS/JS | No build pipeline; fast to load; matches app scope |
| External data | Open Food Facts | Free, no API key, large catalog, includes images |

> `node:sqlite` is currently flagged experimental and emits a startup warning;
> acceptable for a local app. Migration path: `better-sqlite3` (same synchronous
> shape) if a stable driver becomes necessary.

---

## 5. Data Model (SQLite)

### `foods` — seeded local catalog (per 100 g)
| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER PK | autoincrement |
| name | TEXT | unique |
| category | TEXT | protein, grain, vegetable, … |
| calories | REAL | kcal / 100 g |
| protein, carbs, fat, fiber | REAL | grams / 100 g |

Seeded once on first boot (40 common foods) guarded by a row-count check.

### `plans` — saved user plans
| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER PK | autoincrement |
| created_at | TEXT | `datetime('now')` (UTC) |
| name | TEXT | optional label |
| age, sex, height_cm, weight_kg, activity, goal | — | snapshot of inputs |
| bmr, tdee, target_calories, protein_g, carbs_g, fat_g, water_l, bmi | REAL | computed results |

Plans store a denormalized snapshot of both inputs and outputs so history is
stable even if the calculation logic later changes.

---

## 6. Nutrition Algorithms (`nutrition.js`)

- **BMR** — Mifflin-St Jeor:
  `10·kg + 6.25·cm − 5·age + s` where `s = +5` (male) / `−161` (female).
- **TDEE** — `BMR × activityFactor`
  (sedentary 1.2, light 1.375, moderate 1.55, active 1.725, athlete 1.9).
- **Target calories** — `TDEE × (1 + goalAdjustment)`
  (lose −20%, maintain 0, gain +15%).
- **Protein** — `proteinPerKg × kg` (lose 2.0, gain 1.8, maintain 1.6 g/kg).
- **Fat** — 25% of target calories ÷ 9.
- **Carbs** — remaining calories ÷ 4 (floored at 0).
- **Fiber** — ~14 g per 1000 kcal.
- **Water** — ~35 ml per kg body weight.
- **BMI** — `kg / (m²)`, categorized (Underweight/Normal/Overweight/Obese).

### Supplement suggestion logic
Given a food's per-100 g macro profile, compute each macro's share of calories
and flag deficiencies, then recommend up to 3 local foods that best address each
gap:
- protein share < 25% → high-protein foods
- carb share < 30% (non-fat foods) → carb-dense foods
- fiber < 3 g → high-fiber foods
- fat share < 15% → healthy-fat foods

Suggestions are always drawn from the **local** catalog for predictable,
curated results — even when analyzing a food fetched from the web.

---

## 7. REST API

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/plan` | Compute a plan from `{age, sex, heightCm, weightKg, activity, goal}`. Validates ranges; returns targets |
| POST | `/api/plans` | Save a plan snapshot `{name, input, plan}` → `{id}` |
| GET | `/api/plans` | List saved plans (newest first) |
| DELETE | `/api/plans/:id` | Delete a saved plan |
| GET | `/api/foods?q=` | Search local catalog (LIKE match) |
| GET | `/api/foods/external?q=` | Proxy Open Food Facts; normalized results + images |
| POST | `/api/analyze` | Scale any food by `grams` and compute supplements |

**Validation:** `/api/plan` enforces age 1–120, height 50–260 cm, weight
20–400 kg, and a valid sex; returns `400` with a message otherwise.

**External proxy:** server-side `fetch` with an 8s `AbortController` timeout and
a descriptive `User-Agent`. Upstream failures return `502`; the client degrades
to local-only results. Proxying also sidesteps browser CORS.

### Open Food Facts normalization
Each product maps to the internal shape:
`{ source:'off', code, name(+brand), category, calories, protein, carbs, fat,
fiber, image }` using the `*_100g` nutriment fields. Products without
`energy-kcal_100g` or a name are dropped.

---

## 8. Frontend Design (`public/`)

- **SPA with 3 tabs** (Plan / Food / History); only one panel visible at a time.
- **Unit system** (metric ↔ US) persisted in `localStorage`. Switching converts
  the values already entered (height cm ↔ ft+in, weight kg ↔ lb, amount g ↔ oz,
  water L ↔ cups) so no data is lost. The client always sends metric to the API.
- **Theme** (light/dark) via a `data-theme` attribute + CSS custom properties,
  persisted in `localStorage`.
- **Food search** debounced (250 ms): renders instant local results, then async
  web results with thumbnails and a `web`/`local` source tag.
- **Rendering**: results shown via a calorie hero number, animated macro bars
  (width = share of calories), and a stat grid. All dynamic text is HTML-escaped.

---

## 9. Security Considerations

- **XSS** — all user- and API-derived strings rendered through an `escapeHtml`
  helper before insertion into the DOM.
- **SQL injection** — all queries use parameterized statements (`db.prepare`).
- **Input validation** — numeric ranges enforced server-side on `/api/plan`.
- **SSRF/abuse** — external calls go only to a fixed Open Food Facts URL with a
  bounded timeout; no user-controlled host.
- The app binds to localhost and has no auth; it is intended for local use.

---

## 10. Future Work

- Meal logging: record eaten foods and track daily totals against targets.
- Charts (macro donut, weekly trends).
- Persist food favorites; allow custom foods.
- Automated tests for `nutrition.js` (pure functions) and API integration.
- Optional USDA FoodData Central as a second source.
- Containerization for one-command deployment.
