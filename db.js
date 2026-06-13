import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = new DatabaseSync(join(__dirname, 'nutrition.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS foods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    calories REAL NOT NULL,   -- per 100g
    protein REAL NOT NULL,    -- grams per 100g
    carbs REAL NOT NULL,      -- grams per 100g
    fat REAL NOT NULL,        -- grams per 100g
    fiber REAL NOT NULL       -- grams per 100g
  );

  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    name TEXT,
    age INTEGER,
    sex TEXT,
    height_cm REAL,
    weight_kg REAL,
    activity TEXT,
    goal TEXT,
    bmr REAL,
    tdee REAL,
    target_calories REAL,
    protein_g REAL,
    carbs_g REAL,
    fat_g REAL,
    water_l REAL,
    bmi REAL
  );
`);

// Seed the food table once. Values are reasonable per-100g approximations.
const FOOD_SEED = [
  // name, category, calories, protein, carbs, fat, fiber
  ['Chicken breast', 'protein', 165, 31, 0, 3.6, 0],
  ['Salmon', 'protein', 208, 20, 0, 13, 0],
  ['Egg', 'protein', 155, 13, 1.1, 11, 0],
  ['Greek yogurt', 'dairy', 59, 10, 3.6, 0.4, 0],
  ['Tofu', 'protein', 76, 8, 1.9, 4.8, 0.3],
  ['Lentils (cooked)', 'legume', 116, 9, 20, 0.4, 7.9],
  ['Black beans (cooked)', 'legume', 132, 8.9, 24, 0.5, 8.7],
  ['Chickpeas (cooked)', 'legume', 164, 8.9, 27, 2.6, 7.6],
  ['Almonds', 'nuts', 579, 21, 22, 50, 12.5],
  ['Peanut butter', 'nuts', 588, 25, 20, 50, 6],
  ['Walnuts', 'nuts', 654, 15, 14, 65, 6.7],
  ['Brown rice (cooked)', 'grain', 123, 2.7, 26, 1, 1.8],
  ['White rice (cooked)', 'grain', 130, 2.7, 28, 0.3, 0.4],
  ['Quinoa (cooked)', 'grain', 120, 4.4, 21, 1.9, 2.8],
  ['Oats (dry)', 'grain', 389, 17, 66, 7, 11],
  ['Whole wheat bread', 'grain', 247, 13, 41, 3.4, 7],
  ['Pasta (cooked)', 'grain', 158, 6, 31, 0.9, 1.8],
  ['Sweet potato', 'vegetable', 86, 1.6, 20, 0.1, 3],
  ['Potato', 'vegetable', 77, 2, 17, 0.1, 2.2],
  ['Broccoli', 'vegetable', 34, 2.8, 7, 0.4, 2.6],
  ['Spinach', 'vegetable', 23, 2.9, 3.6, 0.4, 2.2],
  ['Kale', 'vegetable', 49, 4.3, 9, 0.9, 3.6],
  ['Carrot', 'vegetable', 41, 0.9, 10, 0.2, 2.8],
  ['Bell pepper', 'vegetable', 31, 1, 6, 0.3, 2.1],
  ['Tomato', 'vegetable', 18, 0.9, 3.9, 0.2, 1.2],
  ['Avocado', 'fruit', 160, 2, 9, 15, 6.7],
  ['Banana', 'fruit', 89, 1.1, 23, 0.3, 2.6],
  ['Apple', 'fruit', 52, 0.3, 14, 0.2, 2.4],
  ['Orange', 'fruit', 47, 0.9, 12, 0.1, 2.4],
  ['Blueberries', 'fruit', 57, 0.7, 14, 0.3, 2.4],
  ['Strawberries', 'fruit', 32, 0.7, 7.7, 0.3, 2],
  ['Milk (whole)', 'dairy', 61, 3.2, 4.8, 3.3, 0],
  ['Cheddar cheese', 'dairy', 403, 25, 1.3, 33, 0],
  ['Cottage cheese', 'dairy', 98, 11, 3.4, 4.3, 0],
  ['Olive oil', 'fat', 884, 0, 0, 100, 0],
  ['Butter', 'fat', 717, 0.9, 0.1, 81, 0],
  ['Beef (lean)', 'protein', 250, 26, 0, 15, 0],
  ['Tuna (canned)', 'protein', 116, 26, 0, 0.8, 0],
  ['Shrimp', 'protein', 99, 24, 0.2, 0.3, 0],
  ['Edamame', 'legume', 121, 12, 9, 5, 5]
];

const count = db.prepare('SELECT COUNT(*) AS c FROM foods').get();
if (count.c === 0) {
  const insert = db.prepare(
    'INSERT INTO foods (name, category, calories, protein, carbs, fat, fiber) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const row of FOOD_SEED) insert.run(...row);
}

export default db;
