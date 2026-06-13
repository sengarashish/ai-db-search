import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import db from './db.js';
import { buildPlan, suggestSupplements } from './nutrition.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

// --- Nutrition plan ---
app.post('/api/plan', (req, res) => {
  const { age, sex, heightCm, weightKg, activity, goal } = req.body || {};
  const a = Number(age), h = Number(heightCm), w = Number(weightKg);
  if (!a || !h || !w || a < 1 || a > 120 || h < 50 || h > 260 || w < 20 || w > 400) {
    return res.status(400).json({ error: 'Please provide valid age, height, and weight.' });
  }
  if (!['male', 'female'].includes(sex)) {
    return res.status(400).json({ error: 'Please select a sex (used by the BMR formula).' });
  }
  const plan = buildPlan({ age: a, sex, heightCm: h, weightKg: w, activity, goal });
  res.json(plan);
});

// --- Save a plan to history ---
app.post('/api/plans', (req, res) => {
  const { name, input, plan } = req.body || {};
  if (!input || !plan) return res.status(400).json({ error: 'Missing plan data.' });
  const stmt = db.prepare(`
    INSERT INTO plans
      (name, age, sex, height_cm, weight_kg, activity, goal, bmr, tdee,
       target_calories, protein_g, carbs_g, fat_g, water_l, bmi)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    name || null, input.age, input.sex, input.heightCm, input.weightKg,
    input.activity, input.goal, plan.bmr, plan.tdee, plan.targetCalories,
    plan.proteinG, plan.carbsG, plan.fatG, plan.waterL, plan.bmi
  );
  res.json({ id: info.lastInsertRowid });
});

app.get('/api/plans', (req, res) => {
  const rows = db.prepare('SELECT * FROM plans ORDER BY created_at DESC, id DESC').all();
  res.json(rows);
});

app.delete('/api/plans/:id', (req, res) => {
  db.prepare('DELETE FROM plans WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// --- Food search & analysis ---
app.get('/api/foods', (req, res) => {
  const q = (req.query.q || '').trim();
  const rows = q
    ? db.prepare('SELECT * FROM foods WHERE name LIKE ? ORDER BY name').all(`%${q}%`)
    : db.prepare('SELECT * FROM foods ORDER BY name').all();
  res.json(rows);
});

// Search Open Food Facts (free, no API key) for more foods + product images.
app.get('/api/foods/external', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json([]);
  const url = 'https://world.openfoodfacts.org/cgi/search.pl?' + new URLSearchParams({
    search_terms: q,
    search_simple: '1',
    action: 'process',
    json: '1',
    page_size: '15',
    fields: 'code,product_name,brands,categories_tags,nutriments,image_front_small_url'
  });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const r = await fetch(url, {
      headers: { 'User-Agent': 'NutriPlan/1.0 (local nutrition app)' },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!r.ok) throw new Error('upstream ' + r.status);
    const data = await r.json();
    const items = (data.products || []).map(normalizeOffProduct).filter(Boolean);
    res.json(items);
  } catch (err) {
    console.error('Open Food Facts search failed:', err.message);
    res.status(502).json({ error: 'Could not reach the external food database.' });
  }
});

function normalizeOffProduct(p) {
  const n = p.nutriments || {};
  const kcal = n['energy-kcal_100g'];
  if (kcal == null || !p.product_name) return null;
  const brand = p.brands ? ` (${p.brands.split(',')[0].trim()})` : '';
  const tag = (p.categories_tags || []).at(-1) || '';
  return {
    source: 'off',
    code: p.code,
    name: (p.product_name + brand).slice(0, 80),
    category: tag.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ') || 'food',
    calories: round(kcal),
    protein: round(n.proteins_100g || 0, 1),
    carbs: round(n.carbohydrates_100g || 0, 1),
    fat: round(n.fat_100g || 0, 1),
    fiber: round(n.fiber_100g || 0, 1),
    image: p.image_front_small_url || null
  };
}

// Unified analyzer: works for both local foods and external ones. The client
// sends the per-100g profile; supplements are computed against the local DB.
app.post('/api/analyze', (req, res) => {
  const f = req.body || {};
  if (!f.name) return res.status(400).json({ error: 'Missing food data.' });
  const grams = Math.max(1, Number(f.grams) || 100);
  const food = {
    id: f.id ?? -1,
    name: f.name,
    category: f.category || 'food',
    calories: Number(f.calories) || 0,
    protein: Number(f.protein) || 0,
    carbs: Number(f.carbs) || 0,
    fat: Number(f.fat) || 0,
    fiber: Number(f.fiber) || 0
  };
  const allFoods = db.prepare('SELECT * FROM foods').all();
  const factor = grams / 100;
  res.json({
    food: { name: food.name, category: food.category, image: f.image || null },
    grams,
    nutrition: {
      calories: round(food.calories * factor),
      protein: round(food.protein * factor, 1),
      carbs: round(food.carbs * factor, 1),
      fat: round(food.fat * factor, 1),
      fiber: round(food.fiber * factor, 1)
    },
    supplements: suggestSupplements(food, allFoods)
  });
});

function round(n, dp = 0) {
  const m = 10 ** dp;
  return Math.round(n * m) / m;
}

app.listen(PORT, () => {
  console.log(`🥗 Nutrition app running at http://localhost:${PORT}`);
});
