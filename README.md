# 🥗 NutriPlan

A local nutrition app that builds a balanced daily nutrition plan from your
details, analyzes individual foods, and suggests complementary ("supplement")
foods to round out a meal. All data is stored locally in SQLite.

## Features

- **Plan calculator** — enter age, sex, height, weight, activity level, and goal
  to get daily calorie targets, macro breakdown (protein/carbs/fat), fiber and
  water goals, plus your BMI. Uses the Mifflin-St Jeor BMR equation.
- **Food analyzer** — search both a built-in food database **and the free
  [Open Food Facts](https://world.openfoodfacts.org) web API** (no key needed)
  for thousands of branded products with images. Scale by amount and see full
  nutrition, plus suggestions for foods that fill nutritional gaps.
- **Metric / US units** — toggle between metric (cm, kg, g) and US/imperial
  (ft+in, lb, oz). Values you've already typed are converted on switch.
- **History** — save plans and revisit or delete them later (stored in SQLite).
- **Modern UI** — responsive layout, light/dark theme, animated macro bars.

> The food web search calls Open Food Facts at runtime, so that feature needs
> an internet connection. Everything else works fully offline.

## Requirements

- Node.js **22.5+** (uses the built-in `node:sqlite` module — no native build).

## Run

```bash
npm install
npm start
```

Then open http://localhost:3000.

For auto-reload during development: `npm run dev`.

## Architecture

| File | Role |
|------|------|
| `server.js` | Express server + REST API |
| `db.js` | SQLite setup and seeded food data |
| `nutrition.js` | BMR/TDEE/macro/BMI math and supplement logic |
| `public/` | Frontend (HTML/CSS/vanilla JS SPA) |

> Estimates are for general guidance only and are not medical advice.
