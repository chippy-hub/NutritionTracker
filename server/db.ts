import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const dbPath = path.join(DATA_DIR, 'caltrack.db');
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS households (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    join_code TEXT UNIQUE NOT NULL,
    created_by TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    household_id TEXT REFERENCES households(id) ON DELETE SET NULL,
    onboarded INTEGER NOT NULL DEFAULT 0,
    diet_profile TEXT NOT NULL DEFAULT 'balanced',
    goal_type TEXT NOT NULL DEFAULT 'maintain',
    calorie_target INTEGER NOT NULL DEFAULT 2000,
    protein_target INTEGER NOT NULL DEFAULT 130,
    carbs_target INTEGER NOT NULL DEFAULT 220,
    fat_target INTEGER NOT NULL DEFAULT 65,
    fiber_target INTEGER NOT NULL DEFAULT 30,
    water_target_ml INTEGER NOT NULL DEFAULT 2500,
    fruit_target INTEGER NOT NULL DEFAULT 2,
    veg_target INTEGER NOT NULL DEFAULT 3,
    activity_level TEXT NOT NULL DEFAULT 'moderate',
    add_watch_calories_pct INTEGER NOT NULL DEFAULT 50,
    fasting_enabled INTEGER NOT NULL DEFAULT 0,
    fasting_window_hours INTEGER NOT NULL DEFAULT 16,
    unit_system TEXT NOT NULL DEFAULT 'imperial',
    height_cm REAL,
    birth_year INTEGER,
    sex TEXT,
    share_life_score INTEGER NOT NULL DEFAULT 1,
    health_sync_token TEXT UNIQUE NOT NULL,
    dark_mode INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invite_codes (
    code TEXT PRIMARY KEY,
    label TEXT,
    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    used_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS foods (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    brand TEXT,
    barcode TEXT UNIQUE,
    serving_size REAL NOT NULL DEFAULT 1,
    serving_unit TEXT NOT NULL DEFAULT 'serving',
    calories REAL NOT NULL,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    fiber REAL NOT NULL DEFAULT 0,
    sugar REAL NOT NULL DEFAULT 0,
    sodium_mg REAL NOT NULL DEFAULT 0,
    is_plant_based INTEGER NOT NULL DEFAULT 0,
    is_anti_inflammatory INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'custom',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_foods_name ON foods(name);

  CREATE TABLE IF NOT EXISTS saved_combos (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    icon TEXT NOT NULL DEFAULT '🥤',
    meal_type TEXT NOT NULL DEFAULT 'breakfast',
    calories REAL NOT NULL,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    fiber REAL NOT NULL DEFAULT 0,
    is_plant_based INTEGER NOT NULL DEFAULT 0,
    is_anti_inflammatory INTEGER NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL DEFAULT '[]',
    is_pinned INTEGER NOT NULL DEFAULT 1,
    use_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS food_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    meal_type TEXT NOT NULL,
    food_id TEXT,
    recipe_id TEXT,
    name TEXT NOT NULL,
    brand TEXT,
    servings REAL NOT NULL DEFAULT 1,
    serving_label TEXT NOT NULL DEFAULT '1 serving',
    calories REAL NOT NULL,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    fiber REAL NOT NULL DEFAULT 0,
    is_plant_based INTEGER NOT NULL DEFAULT 0,
    is_anti_inflammatory INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'search',
    photo_path TEXT,
    notes TEXT,
    logged_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_food_logs_user_date ON food_logs(user_id, log_date);

  CREATE TABLE IF NOT EXISTS daily_habits (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    water_ml INTEGER NOT NULL DEFAULT 0,
    fruits_count INTEGER NOT NULL DEFAULT 0,
    veggies_count INTEGER NOT NULL DEFAULT 0,
    fasting_start_at TEXT,
    fasting_end_at TEXT,
    notes TEXT,
    UNIQUE(user_id, log_date)
  );

  CREATE TABLE IF NOT EXISTS body_measurements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    weight_kg REAL,
    body_fat_pct REAL,
    waist_cm REAL,
    hips_cm REAL,
    chest_cm REAL,
    source TEXT NOT NULL DEFAULT 'manual',
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_measurements_user_date ON body_measurements(user_id, log_date);

  CREATE TABLE IF NOT EXISTS apple_health_daily (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    log_date TEXT NOT NULL,
    active_calories REAL NOT NULL DEFAULT 0,
    basal_calories REAL NOT NULL DEFAULT 0,
    steps INTEGER NOT NULL DEFAULT 0,
    exercise_minutes REAL NOT NULL DEFAULT 0,
    resting_hr REAL,
    sleep_hours REAL,
    water_ml INTEGER NOT NULL DEFAULT 0,
    workouts_json TEXT NOT NULL DEFAULT '[]',
    synced_at TEXT NOT NULL,
    UNIQUE(user_id, log_date)
  );

  CREATE TABLE IF NOT EXISTS recipes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    household_id TEXT REFERENCES households(id) ON DELETE SET NULL,
    visibility TEXT NOT NULL DEFAULT 'household',
    title TEXT NOT NULL,
    description TEXT,
    servings INTEGER NOT NULL DEFAULT 4,
    prep_minutes INTEGER DEFAULT 15,
    cook_minutes INTEGER DEFAULT 20,
    diet_tags_json TEXT NOT NULL DEFAULT '[]',
    is_plant_based INTEGER NOT NULL DEFAULT 0,
    is_anti_inflammatory INTEGER NOT NULL DEFAULT 0,
    calories_per_serving REAL NOT NULL DEFAULT 0,
    protein_per_serving REAL NOT NULL DEFAULT 0,
    carbs_per_serving REAL NOT NULL DEFAULT 0,
    fat_per_serving REAL NOT NULL DEFAULT 0,
    fiber_per_serving REAL NOT NULL DEFAULT 0,
    ingredients_json TEXT NOT NULL DEFAULT '[]',
    instructions_json TEXT NOT NULL DEFAULT '[]',
    source_url TEXT,
    photo_path TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS grocery_items (
    id TEXT PRIMARY KEY,
    household_id TEXT REFERENCES households(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    quantity TEXT,
    category TEXT NOT NULL DEFAULT 'Produce',
    recipe_id TEXT,
    checked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

export function getAppSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setAppSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const existing = getAppSetting('session_secret');
  if (existing) return existing;
  const generated = crypto.randomBytes(32).toString('hex');
  setAppSetting('session_secret', generated);
  return generated;
}

interface SeedFood {
  name: string;
  brand: string | null;
  serving_size: number;
  serving_unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar?: number;
  sodium_mg?: number;
  is_plant_based: number;
  is_anti_inflammatory: number;
}

const STARTER_FOODS: SeedFood[] = [
  // Huel Lineup (100% plant-based)
  {
    name: 'Huel Black Edition — Vanilla',
    brand: 'Huel',
    serving_size: 2,
    serving_unit: 'scoops (90g)',
    calories: 400,
    protein: 40,
    carbs: 17,
    fat: 18,
    fiber: 6,
    sugar: 4.4,
    sodium_mg: 440,
    is_plant_based: 1,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Huel Black Edition — Chocolate',
    brand: 'Huel',
    serving_size: 2,
    serving_unit: 'scoops (90g)',
    calories: 400,
    protein: 40,
    carbs: 17,
    fat: 18,
    fiber: 7,
    sugar: 4.5,
    sodium_mg: 420,
    is_plant_based: 1,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Huel Black Edition — Salted Caramel',
    brand: 'Huel',
    serving_size: 2,
    serving_unit: 'scoops (90g)',
    calories: 400,
    protein: 40,
    carbs: 18,
    fat: 18,
    fiber: 6,
    sugar: 4.6,
    sodium_mg: 520,
    is_plant_based: 1,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Huel Black Edition — Unflavored & Unsweetened',
    brand: 'Huel',
    serving_size: 2,
    serving_unit: 'scoops (90g)',
    calories: 400,
    protein: 40,
    carbs: 16,
    fat: 18,
    fiber: 7,
    sugar: 1.5,
    sodium_mg: 380,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Huel Powder v3.1 — Vanilla',
    brand: 'Huel',
    serving_size: 2,
    serving_unit: 'scoops (100g)',
    calories: 400,
    protein: 30,
    carbs: 38,
    fat: 13,
    fiber: 8,
    sugar: 1.5,
    sodium_mg: 420,
    is_plant_based: 1,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Huel Ready-to-Drink — Chocolate',
    brand: 'Huel',
    serving_size: 1,
    serving_unit: 'bottle (500ml)',
    calories: 400,
    protein: 20,
    carbs: 37,
    fat: 19,
    fiber: 6,
    sugar: 4.5,
    sodium_mg: 360,
    is_plant_based: 1,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Huel Hot & Savory — Thai Green Curry',
    brand: 'Huel',
    serving_size: 2,
    serving_unit: 'scoops (96g)',
    calories: 400,
    protein: 24,
    carbs: 45,
    fat: 12,
    fiber: 7,
    sugar: 4,
    sodium_mg: 620,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Huel Hot & Savory — Mexican Chili',
    brand: 'Huel',
    serving_size: 2,
    serving_unit: 'scoops (95g)',
    calories: 400,
    protein: 25,
    carbs: 48,
    fat: 9,
    fiber: 11,
    sugar: 5,
    sodium_mg: 610,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  // Plant-based & anti-inflammatory staples
  {
    name: 'Wild Blueberries',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (148g)',
    calories: 80,
    protein: 1,
    carbs: 18,
    fat: 0.5,
    fiber: 6,
    sugar: 10,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Organic Baby Spinach',
    brand: null,
    serving_size: 2,
    serving_unit: 'cups (60g)',
    calories: 14,
    protein: 1.7,
    carbs: 2.2,
    fat: 0.2,
    fiber: 1.4,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Lacinato Kale (chopped)',
    brand: null,
    serving_size: 2,
    serving_unit: 'cups (67g)',
    calories: 33,
    protein: 2.9,
    carbs: 6,
    fat: 0.6,
    fiber: 2.7,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Avocado (half)',
    brand: null,
    serving_size: 0.5,
    serving_unit: 'medium (75g)',
    calories: 120,
    protein: 1.5,
    carbs: 6,
    fat: 11,
    fiber: 5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Extra Virgin Olive Oil',
    brand: null,
    serving_size: 1,
    serving_unit: 'tbsp (15ml)',
    calories: 119,
    protein: 0,
    carbs: 0,
    fat: 13.5,
    fiber: 0,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Chia Seeds',
    brand: null,
    serving_size: 2,
    serving_unit: 'tbsp (28g)',
    calories: 138,
    protein: 4.7,
    carbs: 12,
    fat: 8.7,
    fiber: 9.8,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Ground Flaxseed',
    brand: null,
    serving_size: 2,
    serving_unit: 'tbsp (14g)',
    calories: 75,
    protein: 2.6,
    carbs: 4,
    fat: 6,
    fiber: 3.8,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Hemp Hearts',
    brand: null,
    serving_size: 3,
    serving_unit: 'tbsp (30g)',
    calories: 166,
    protein: 9.5,
    carbs: 2.6,
    fat: 14.6,
    fiber: 1.2,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Raw Walnuts',
    brand: null,
    serving_size: 1,
    serving_unit: 'oz (28g)',
    calories: 185,
    protein: 4.3,
    carbs: 3.9,
    fat: 18.5,
    fiber: 1.9,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Organic Extra-Firm Tofu',
    brand: null,
    serving_size: 150,
    serving_unit: 'g (1/3 block)',
    calories: 135,
    protein: 15,
    carbs: 3,
    fat: 7.5,
    fiber: 1.5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Organic Tempeh',
    brand: null,
    serving_size: 100,
    serving_unit: 'g',
    calories: 192,
    protein: 20,
    carbs: 7.6,
    fat: 11,
    fiber: 5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Shelled Edamame (steamed)',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (155g)',
    calories: 188,
    protein: 18.5,
    carbs: 13.8,
    fat: 8,
    fiber: 8,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Cooked Red Lentils',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (198g)',
    calories: 230,
    protein: 17.9,
    carbs: 39.9,
    fat: 0.8,
    fiber: 15.6,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Chickpeas (cooked)',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (164g)',
    calories: 269,
    protein: 14.5,
    carbs: 45,
    fat: 4.2,
    fiber: 12.5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Cooked Quinoa',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (185g)',
    calories: 222,
    protein: 8.1,
    carbs: 39.4,
    fat: 3.6,
    fiber: 5.2,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Baked Sweet Potato',
    brand: null,
    serving_size: 1,
    serving_unit: 'medium (150g)',
    calories: 135,
    protein: 3,
    carbs: 31,
    fat: 0.2,
    fiber: 5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Steamed Broccoli Florets',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (156g)',
    calories: 55,
    protein: 3.7,
    carbs: 11.2,
    fat: 0.6,
    fiber: 5.1,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Turmeric Ginger Wellness Shot',
    brand: null,
    serving_size: 1,
    serving_unit: 'shot (60ml)',
    calories: 25,
    protein: 0.5,
    carbs: 5,
    fat: 0,
    fiber: 0.5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Matcha Oat Milk Latte (unsweetened)',
    brand: null,
    serving_size: 1,
    serving_unit: '12 oz cup',
    calories: 120,
    protein: 3,
    carbs: 16,
    fat: 5,
    fiber: 2,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Unsweetened Oat Milk',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (240ml)',
    calories: 90,
    protein: 2,
    carbs: 15,
    fat: 2.5,
    fiber: 2,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Unsweetened Almond Milk',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (240ml)',
    calories: 30,
    protein: 1,
    carbs: 1,
    fat: 2.5,
    fiber: 1,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Rolled Oats (dry)',
    brand: null,
    serving_size: 0.5,
    serving_unit: 'cup (40g)',
    calories: 150,
    protein: 5,
    carbs: 27,
    fat: 3,
    fiber: 4,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Fresh Raspberries',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (123g)',
    calories: 64,
    protein: 1.5,
    carbs: 14.7,
    fat: 0.8,
    fiber: 8,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Fresh Strawberries',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (152g)',
    calories: 49,
    protein: 1,
    carbs: 11.7,
    fat: 0.5,
    fiber: 3,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Raw Almonds',
    brand: null,
    serving_size: 1,
    serving_unit: 'oz (28g)',
    calories: 164,
    protein: 6,
    carbs: 6,
    fat: 14,
    fiber: 3.5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  // Everyday foods
  {
    name: 'Banana (medium)',
    brand: null,
    serving_size: 1,
    serving_unit: 'medium (118g)',
    calories: 105,
    protein: 1.3,
    carbs: 27,
    fat: 0.4,
    fiber: 3.1,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Honeycrisp Apple',
    brand: null,
    serving_size: 1,
    serving_unit: 'medium (182g)',
    calories: 95,
    protein: 0.5,
    carbs: 25,
    fat: 0.3,
    fiber: 4.4,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Pasture-Raised Eggs (2 large)',
    brand: null,
    serving_size: 2,
    serving_unit: 'large eggs',
    calories: 144,
    protein: 12.6,
    carbs: 0.7,
    fat: 9.5,
    fiber: 0,
    is_plant_based: 0,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Plain Nonfat Greek Yogurt',
    brand: null,
    serving_size: 170,
    serving_unit: 'g (3/4 cup)',
    calories: 100,
    protein: 18,
    carbs: 6,
    fat: 0,
    fiber: 0,
    is_plant_based: 0,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Grilled Chicken Breast',
    brand: null,
    serving_size: 4,
    serving_unit: 'oz (113g)',
    calories: 187,
    protein: 35,
    carbs: 0,
    fat: 4,
    fiber: 0,
    is_plant_based: 0,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Wild Atlantic Salmon (baked)',
    brand: null,
    serving_size: 4,
    serving_unit: 'oz (113g)',
    calories: 206,
    protein: 25,
    carbs: 0,
    fat: 11,
    fiber: 0,
    is_plant_based: 0,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Artisan Sourdough Bread',
    brand: null,
    serving_size: 1,
    serving_unit: 'slice (50g)',
    calories: 130,
    protein: 4.5,
    carbs: 26,
    fat: 0.5,
    fiber: 1.5,
    is_plant_based: 1,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Natural Peanut Butter',
    brand: null,
    serving_size: 2,
    serving_unit: 'tbsp (32g)',
    calories: 190,
    protein: 8,
    carbs: 6,
    fat: 16,
    fiber: 3,
    is_plant_based: 1,
    is_anti_inflammatory: 0,
  },
  {
    name: 'Raw Almond Butter',
    brand: null,
    serving_size: 2,
    serving_unit: 'tbsp (32g)',
    calories: 196,
    protein: 6.7,
    carbs: 6,
    fat: 17.8,
    fiber: 3.3,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Cooked Brown Rice',
    brand: null,
    serving_size: 1,
    serving_unit: 'cup (195g)',
    calories: 218,
    protein: 4.5,
    carbs: 45.8,
    fat: 1.6,
    fiber: 3.5,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
  {
    name: 'Black Coffee (brewed)',
    brand: null,
    serving_size: 12,
    serving_unit: 'fl oz',
    calories: 5,
    protein: 0.3,
    carbs: 0,
    fat: 0,
    fiber: 0,
    is_plant_based: 1,
    is_anti_inflammatory: 1,
  },
];

function seedFoods(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM foods').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const insert = db.prepare(`
    INSERT INTO foods (
      id, user_id, name, brand, barcode, serving_size, serving_unit,
      calories, protein, carbs, fat, fiber, sugar, sodium_mg,
      is_plant_based, is_anti_inflammatory, source, created_at
    ) VALUES (?, NULL, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', ?)
  `);

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    for (const f of STARTER_FOODS) {
      insert.run(
        crypto.randomUUID(),
        f.name,
        f.brand,
        f.serving_size,
        f.serving_unit,
        f.calories,
        f.protein,
        f.carbs,
        f.fat,
        f.fiber,
        f.sugar ?? 0,
        f.sodium_mg ?? 0,
        f.is_plant_based,
        f.is_anti_inflammatory,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function seedStarterRecipesForAdmin(adminUserId: string, householdId: string | null): void {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM recipes').get() as { cnt: number };
  if (existing.cnt > 0) return;

  const now = new Date().toISOString();
  const starterRecipes = [
    {
      title: 'Golden Turmeric Red Lentil & Spinach Bowl',
      description:
        'Warming, 100% plant-based and deeply anti-inflammatory red lentil curry with fresh ginger, turmeric, garlic, and wilted baby spinach.',
      servings: 4,
      prep_minutes: 10,
      cook_minutes: 25,
      diet_tags: ['Plant-Based', 'Anti-Inflammatory', 'High-Fiber'],
      is_plant_based: 1,
      is_anti_inflammatory: 1,
      calories_per_serving: 365,
      protein_per_serving: 19,
      carbs_per_serving: 52,
      fat_per_serving: 9,
      fiber_per_serving: 14,
      ingredients: [
        { name: 'Dry Red Lentils (rinsed)', quantity: '1.5 cups', category: 'Pantry' },
        { name: 'Ground Turmeric', quantity: '2 tsp', category: 'Pantry' },
        { name: 'Fresh Ginger (grated)', quantity: '1 tbsp', category: 'Produce' },
        { name: 'Garlic Cloves (minced)', quantity: '3 cloves', category: 'Produce' },
        { name: 'Light Coconut Milk', quantity: '1 can (400ml)', category: 'Pantry' },
        { name: 'Low-Sodium Vegetable Broth', quantity: '2.5 cups', category: 'Pantry' },
        { name: 'Organic Baby Spinach', quantity: '4 cups', category: 'Produce' },
        { name: 'Extra Virgin Olive Oil', quantity: '1 tbsp', category: 'Pantry' },
        { name: 'Fresh Lemon Juice', quantity: '2 tbsp', category: 'Produce' },
      ],
      instructions: [
        'Warm extra virgin olive oil in a large pot over medium heat. Sauté garlic and grated ginger for 2 minutes until fragrant.',
        'Stir in turmeric, black pepper (boosts curcumin absorption), and rinsed red lentils.',
        'Pour in vegetable broth and light coconut milk. Simmer 18–20 minutes until lentils are tender and creamy.',
        'Fold in baby spinach and fresh lemon juice off the heat until wilted. Serve warm.',
      ],
    },
    {
      title: 'Wild Blueberry, Chia & Hemp Anti-Inflammatory Smoothie',
      description:
        'Polyphenol-rich smoothie loaded with omega-3s from chia and hemp hearts plus leafy greens.',
      servings: 1,
      prep_minutes: 5,
      cook_minutes: 0,
      diet_tags: ['Plant-Based', 'Anti-Inflammatory', 'Quick'],
      is_plant_based: 1,
      is_anti_inflammatory: 1,
      calories_per_serving: 345,
      protein_per_serving: 14,
      carbs_per_serving: 38,
      fat_per_serving: 16,
      fiber_per_serving: 14,
      ingredients: [
        { name: 'Frozen Wild Blueberries', quantity: '1 cup', category: 'Produce' },
        { name: 'Organic Baby Spinach', quantity: '1.5 cups', category: 'Produce' },
        { name: 'Chia Seeds', quantity: '1 tbsp', category: 'Pantry' },
        { name: 'Hemp Hearts', quantity: '2 tbsp', category: 'Pantry' },
        { name: 'Unsweetened Almond Milk', quantity: '1 cup', category: 'Refrigerated' },
        { name: 'Fresh Ginger (peeled)', quantity: '1/2 inch piece', category: 'Produce' },
      ],
      instructions: [
        'Add almond milk and baby spinach to a high-speed blender and blend until smooth.',
        'Add wild blueberries, chia seeds, hemp hearts, and ginger. Blend 45 seconds until creamy.',
      ],
    },
    {
      title: 'Mediterranean Chickpea, Quinoa & Avocado Crunch Salad',
      description:
        'Bright, anti-inflammatory lunch bowl dressed in lemon, extra virgin olive oil, and herbs.',
      servings: 2,
      prep_minutes: 15,
      cook_minutes: 0,
      diet_tags: ['Plant-Based', 'Anti-Inflammatory', 'Mediterranean'],
      is_plant_based: 1,
      is_anti_inflammatory: 1,
      calories_per_serving: 460,
      protein_per_serving: 16,
      carbs_per_serving: 54,
      fat_per_serving: 21,
      fiber_per_serving: 13,
      ingredients: [
        { name: 'Cooked Quinoa', quantity: '1.5 cups', category: 'Pantry' },
        { name: 'Chickpeas (rinsed & drained)', quantity: '1 can (15 oz)', category: 'Pantry' },
        { name: 'English Cucumber (diced)', quantity: '1 cup', category: 'Produce' },
        { name: 'Cherry Tomatoes (halved)', quantity: '1 cup', category: 'Produce' },
        { name: 'Avocado (diced)', quantity: '1 medium', category: 'Produce' },
        { name: 'Fresh Parsley (chopped)', quantity: '1/2 cup', category: 'Produce' },
        { name: 'Extra Virgin Olive Oil', quantity: '2 tbsp', category: 'Pantry' },
        { name: 'Lemon Juice', quantity: '2 tbsp', category: 'Produce' },
      ],
      instructions: [
        'Whisk olive oil, lemon juice, dried oregano, sea salt, and cracked pepper in a large bowl.',
        'Toss quinoa, chickpeas, cucumber, tomatoes, and parsley with the dressing.',
        'Top with diced avocado right before serving.',
      ],
    },
    {
      title: 'High-Protein Huel Black & Berry Overnight Oats',
      description:
        'Fast grab-and-go breakfast combining rolled oats with Huel Black Edition and berries.',
      servings: 1,
      prep_minutes: 5,
      cook_minutes: 0,
      diet_tags: ['Plant-Based', 'High-Protein', 'Meal Prep'],
      is_plant_based: 1,
      is_anti_inflammatory: 0,
      calories_per_serving: 470,
      protein_per_serving: 28,
      carbs_per_serving: 51,
      fat_per_serving: 15,
      fiber_per_serving: 11,
      ingredients: [
        { name: 'Rolled Oats', quantity: '1/2 cup', category: 'Pantry' },
        { name: 'Huel Black Edition — Vanilla', quantity: '1 scoop (45g)', category: 'Pantry' },
        { name: 'Chia Seeds', quantity: '1 tbsp', category: 'Pantry' },
        { name: 'Unsweetened Oat Milk', quantity: '3/4 cup', category: 'Refrigerated' },
        { name: 'Fresh Raspberries or Blueberries', quantity: '1/2 cup', category: 'Produce' },
      ],
      instructions: [
        'Stir rolled oats, Huel Black scoop, chia seeds, and oat milk together in a jar until smooth.',
        'Refrigerate overnight (or at least 4 hours) and top with fresh berries in the morning.',
      ],
    },
  ];

  const insert = db.prepare(`
    INSERT INTO recipes (
      id, user_id, household_id, visibility, title, description, servings,
      prep_minutes, cook_minutes, diet_tags_json, is_plant_based, is_anti_inflammatory,
      calories_per_serving, protein_per_serving, carbs_per_serving, fat_per_serving, fiber_per_serving,
      ingredients_json, instructions_json, source_url, photo_path, created_at
    ) VALUES (?, ?, ?, 'group', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const r of starterRecipes) {
      insert.run(
        crypto.randomUUID(),
        adminUserId,
        householdId,
        r.title,
        r.description,
        r.servings,
        r.prep_minutes,
        r.cook_minutes,
        JSON.stringify(r.diet_tags),
        r.is_plant_based,
        r.is_anti_inflammatory,
        r.calories_per_serving,
        r.protein_per_serving,
        r.carbs_per_serving,
        r.fat_per_serving,
        r.fiber_per_serving,
        JSON.stringify(r.ingredients),
        JSON.stringify(r.instructions),
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

seedFoods();
