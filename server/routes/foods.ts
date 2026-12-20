import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';
import { searchFoods, lookupBarcode } from '../services/foodLookup.js';

const router = Router();

router.get('/search', requireAuth, async (req: AuthedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const plantOnly = req.query.plantBased === 'true' || req.query.plantBased === '1';
  const foods = await searchFoods(q, req.user!.id, plantOnly);
  res.json({ foods });
});

router.get('/barcode/:code', requireAuth, async (req, res) => {
  const food = await lookupBarcode(String(req.params.code));
  if (!food) {
    res.status(404).json({ error: 'Barcode not found in database. Try snapping the nutrition label!' });
    return;
  }
  res.json({ food });
});

router.get('/recent', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT name, brand, serving_label, calories, protein, carbs, fat, fiber,
              is_plant_based, is_anti_inflammatory, MAX(logged_at) as last_logged
       FROM food_logs
       WHERE user_id = ?
       GROUP BY name, COALESCE(brand, '')
       ORDER BY last_logged DESC
       LIMIT 15`
    )
    .all(req.user!.id);
  res.json({ recent: rows });
});

const createFoodSchema = z.object({
  name: z.string().min(1).max(140),
  brand: z.string().max(80).nullable().optional(),
  barcode: z.string().max(40).nullable().optional(),
  serving_size: z.number().positive().default(1),
  serving_unit: z.string().min(1).max(40).default('serving'),
  calories: z.number().min(0),
  protein: z.number().min(0).default(0),
  carbs: z.number().min(0).default(0),
  fat: z.number().min(0).default(0),
  fiber: z.number().min(0).default(0),
  sugar: z.number().min(0).default(0),
  sodium_mg: z.number().min(0).default(0),
  is_plant_based: z.boolean().default(false),
  is_anti_inflammatory: z.boolean().default(false),
  source: z.string().default('custom'),
});

router.post('/', requireAuth, (req: AuthedRequest, res) => {
  const parsed = createFoodSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid food data' });
    return;
  }
  const d = parsed.data;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO foods (
      id, user_id, name, brand, barcode, serving_size, serving_unit,
      calories, protein, carbs, fat, fiber, sugar, sodium_mg,
      is_plant_based, is_anti_inflammatory, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.user!.id,
    d.name.trim(),
    d.brand?.trim() || null,
    d.barcode?.trim() || null,
    d.serving_size,
    d.serving_unit,
    d.calories,
    d.protein,
    d.carbs,
    d.fat,
    d.fiber,
    d.sugar,
    d.sodium_mg,
    d.is_plant_based ? 1 : 0,
    d.is_anti_inflammatory ? 1 : 0,
    d.source,
    now
  );

  const created = db.prepare('SELECT * FROM foods WHERE id = ?').get(id);
  res.status(201).json({ food: created });
});

// Saved Combos (Huel shakes, morning coffee, favorite bowls)
router.get('/combos', requireAuth, (req: AuthedRequest, res) => {
  const combos = db
    .prepare('SELECT * FROM saved_combos WHERE user_id = ? ORDER BY is_pinned DESC, use_count DESC, created_at DESC')
    .all(req.user!.id);
  res.json({ combos });
});

const comboSchema = z.object({
  name: z.string().min(1).max(100),
  icon: z.string().max(8).default('🥤'),
  meal_type: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).default('breakfast'),
  calories: z.number().min(0),
  protein: z.number().min(0).default(0),
  carbs: z.number().min(0).default(0),
  fat: z.number().min(0).default(0),
  fiber: z.number().min(0).default(0),
  is_plant_based: z.boolean().default(false),
  is_anti_inflammatory: z.boolean().default(false),
  is_pinned: z.boolean().default(true),
  items: z.array(z.any()).optional(),
});

router.post('/combos', requireAuth, (req: AuthedRequest, res) => {
  const parsed = comboSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid combo' });
    return;
  }
  const d = parsed.data;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO saved_combos (
      id, user_id, name, icon, meal_type, calories, protein, carbs, fat, fiber,
      is_plant_based, is_anti_inflammatory, items_json, is_pinned, use_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    req.user!.id,
    d.name.trim(),
    d.icon,
    d.meal_type,
    d.calories,
    d.protein,
    d.carbs,
    d.fat,
    d.fiber,
    d.is_plant_based ? 1 : 0,
    d.is_anti_inflammatory ? 1 : 0,
    JSON.stringify(d.items || []),
    d.is_pinned ? 1 : 0,
    now
  );

  const combo = db.prepare('SELECT * FROM saved_combos WHERE id = ?').get(id);
  res.status(201).json({ combo });
});

router.delete('/combos/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM saved_combos WHERE id = ? AND user_id = ?').run(
    String(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

router.post('/combos/:id/log', requireAuth, (req: AuthedRequest, res) => {
  const combo = db
    .prepare('SELECT * FROM saved_combos WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as
    | {
        id: string;
        name: string;
        meal_type: string;
        calories: number;
        protein: number;
        carbs: number;
        fat: number;
        fiber: number;
        is_plant_based: number;
        is_anti_inflammatory: number;
      }
    | undefined;

  if (!combo) {
    res.status(404).json({ error: 'Saved combo not found' });
    return;
  }

  const logDate =
    typeof req.body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date)
      ? req.body.date
      : new Date().toISOString().slice(0, 10);
  const mealType =
    typeof req.body?.meal_type === 'string' &&
    ['breakfast', 'lunch', 'dinner', 'snack'].includes(req.body.meal_type)
      ? req.body.meal_type
      : combo.meal_type;
  const servings = Number(req.body?.servings) > 0 ? Number(req.body.servings) : 1;

  const logId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO food_logs (
      id, user_id, log_date, meal_type, food_id, recipe_id, name, brand,
      servings, serving_label, calories, protein, carbs, fat, fiber,
      is_plant_based, is_anti_inflammatory, source, logged_at
    ) VALUES (?, ?, ?, ?, NULL, NULL, ?, 'Saved Combo', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'combo', ?)
  `).run(
    logId,
    req.user!.id,
    logDate,
    mealType,
    combo.name,
    servings,
    servings === 1 ? '1 combo' : `${servings} combos`,
    Math.round(combo.calories * servings),
    Math.round(combo.protein * servings * 10) / 10,
    Math.round(combo.carbs * servings * 10) / 10,
    Math.round(combo.fat * servings * 10) / 10,
    Math.round(combo.fiber * servings * 10) / 10,
    combo.is_plant_based,
    combo.is_anti_inflammatory,
    now
  );

  db.prepare('UPDATE saved_combos SET use_count = use_count + 1 WHERE id = ?').run(combo.id);
  const created = db.prepare('SELECT * FROM food_logs WHERE id = ?').get(logId);
  res.status(201).json({ log: created });
});

export default router;
