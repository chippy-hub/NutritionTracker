import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, UPLOADS_DIR } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';

const router = Router();

function validDate(d: unknown): string {
  if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return new Date().toISOString().slice(0, 10);
}

function getOrCreateHabits(userId: string, logDate: string) {
  let row = db
    .prepare('SELECT * FROM daily_habits WHERE user_id = ? AND log_date = ?')
    .get(userId, logDate) as
    | {
        id: string;
        user_id: string;
        log_date: string;
        water_ml: number;
        fruits_count: number;
        veggies_count: number;
        fasting_start_at: string | null;
        fasting_end_at: string | null;
        notes: string | null;
      }
    | undefined;

  if (!row) {
    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO daily_habits (id, user_id, log_date, water_ml, fruits_count, veggies_count) VALUES (?, ?, ?, 0, 0, 0)'
    ).run(id, userId, logDate);
    row = db
      .prepare('SELECT * FROM daily_habits WHERE id = ?')
      .get(id) as typeof row;
  }
  return row!;
}

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const date = validDate(req.query.date);
  const uid = req.user!.id;

  const logs = db
    .prepare('SELECT * FROM food_logs WHERE user_id = ? AND log_date = ? ORDER BY logged_at ASC')
    .all(uid, date) as Array<{
    id: string;
    meal_type: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    is_plant_based: number;
    is_anti_inflammatory: number;
  }>;

  const habits = getOrCreateHabits(uid, date);
  const watch = db
    .prepare('SELECT * FROM apple_health_daily WHERE user_id = ? AND log_date = ?')
    .get(uid, date) as
    | {
        active_calories: number;
        basal_calories: number;
        steps: number;
        exercise_minutes: number;
        resting_hr: number | null;
        sleep_hours: number | null;
        water_ml: number;
        workouts_json: string;
        synced_at: string;
      }
    | undefined;

  const combos = db
    .prepare(
      'SELECT * FROM saved_combos WHERE user_id = ? AND is_pinned = 1 ORDER BY use_count DESC, created_at DESC LIMIT 12'
    )
    .all(uid);

  const totals = logs.reduce(
    (acc, item) => {
      acc.calories += item.calories;
      acc.protein += item.protein;
      acc.carbs += item.carbs;
      acc.fat += item.fat;
      acc.fiber += item.fiber;
      return acc;
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }
  );

  const watchBonusCalories = watch
    ? Math.round((watch.active_calories * req.user!.add_watch_calories_pct) / 100)
    : 0;

  const effectiveCalorieBudget = req.user!.calorie_target + watchBonusCalories;
  const effectiveWaterMl = Math.max(habits.water_ml, watch?.water_ml || 0);

  res.json({
    date,
    logs,
    totals: {
      calories: Math.round(totals.calories),
      protein: Math.round(totals.protein * 10) / 10,
      carbs: Math.round(totals.carbs * 10) / 10,
      fat: Math.round(totals.fat * 10) / 10,
      fiber: Math.round(totals.fiber * 10) / 10,
    },
    budget: {
      base_calories: req.user!.calorie_target,
      watch_bonus_calories: watchBonusCalories,
      effective_calories: effectiveCalorieBudget,
      remaining_calories: Math.round(effectiveCalorieBudget - totals.calories),
    },
    habits: {
      ...habits,
      effective_water_ml: effectiveWaterMl,
    },
    watch: watch
      ? {
          ...watch,
          workouts: JSON.parse(watch.workouts_json || '[]'),
        }
      : null,
    combos,
  });
});

const logItemSchema = z.object({
  meal_type: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  food_id: z.string().nullable().optional(),
  recipe_id: z.string().nullable().optional(),
  name: z.string().min(1).max(160),
  brand: z.string().max(80).nullable().optional(),
  servings: z.number().positive().default(1),
  serving_label: z.string().max(80).default('1 serving'),
  calories: z.number().min(0),
  protein: z.number().min(0).default(0),
  carbs: z.number().min(0).default(0),
  fat: z.number().min(0).default(0),
  fiber: z.number().min(0).default(0),
  is_plant_based: z.boolean().default(false),
  is_anti_inflammatory: z.boolean().default(false),
  source: z.string().default('search'),
  notes: z.string().max(300).nullable().optional(),
});

const logBatchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  photoDataUrl: z.string().optional(),
  items: z.array(logItemSchema).min(1),
});

function savePhotoIfProvided(dataUrl?: string): string | null {
  if (!dataUrl) return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 8 * 1024 * 1024) return null;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
  return `/uploads/${filename}`;
}

router.post('/log', requireAuth, (req: AuthedRequest, res) => {
  const parsed = logBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid meal log' });
    return;
  }

  const logDate = validDate(parsed.data.date);
  const photoPath = savePhotoIfProvided(parsed.data.photoDataUrl);
  const now = new Date().toISOString();

  const insert = db.prepare(`
    INSERT INTO food_logs (
      id, user_id, log_date, meal_type, food_id, recipe_id, name, brand,
      servings, serving_label, calories, protein, carbs, fat, fiber,
      is_plant_based, is_anti_inflammatory, source, photo_path, notes, logged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const createdIds: string[] = [];
  db.exec('BEGIN');
  try {
    for (const item of parsed.data.items) {
      const id = crypto.randomUUID();
      createdIds.push(id);
      insert.run(
        id,
        req.user!.id,
        logDate,
        item.meal_type,
        item.food_id || null,
        item.recipe_id || null,
        item.name.trim(),
        item.brand?.trim() || null,
        item.servings,
        item.serving_label,
        Math.round(item.calories),
        Math.round(item.protein * 10) / 10,
        Math.round(item.carbs * 10) / 10,
        Math.round(item.fat * 10) / 10,
        Math.round(item.fiber * 10) / 10,
        item.is_plant_based ? 1 : 0,
        item.is_anti_inflammatory ? 1 : 0,
        item.source,
        photoPath,
        item.notes || null,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const placeholders = createdIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM food_logs WHERE id IN (${placeholders})`)
    .all(...createdIds);
  res.status(201).json({ logs: rows });
});

router.put('/log/:id', requireAuth, (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT * FROM food_logs WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), req.user!.id) as
    | {
        id: string;
        servings: number;
        calories: number;
        protein: number;
        carbs: number;
        fat: number;
        fiber: number;
        meal_type: string;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Log entry not found' });
    return;
  }

  const newServings =
    typeof req.body?.servings === 'number' && req.body.servings > 0
      ? req.body.servings
      : existing.servings;
  const factor = newServings / (existing.servings || 1);
  const newMealType =
    typeof req.body?.meal_type === 'string' &&
    ['breakfast', 'lunch', 'dinner', 'snack'].includes(req.body.meal_type)
      ? req.body.meal_type
      : existing.meal_type;

  db.prepare(`
    UPDATE food_logs SET
      meal_type = ?,
      servings = ?,
      serving_label = ?,
      calories = ?,
      protein = ?,
      carbs = ?,
      fat = ?,
      fiber = ?
    WHERE id = ? AND user_id = ?
  `).run(
    newMealType,
    newServings,
    `${newServings} serving${newServings === 1 ? '' : 's'}`,
    Math.round(existing.calories * factor),
    Math.round(existing.protein * factor * 10) / 10,
    Math.round(existing.carbs * factor * 10) / 10,
    Math.round(existing.fat * factor * 10) / 10,
    Math.round(existing.fiber * factor * 10) / 10,
    existing.id,
    req.user!.id
  );

  const updated = db.prepare('SELECT * FROM food_logs WHERE id = ?').get(existing.id);
  res.json({ log: updated });
});

router.delete('/log/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM food_logs WHERE id = ? AND user_id = ?').run(
    String(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

router.post('/copy-yesterday', requireAuth, (req: AuthedRequest, res) => {
  const targetDate = validDate(req.body?.date);
  const [y, m, d] = targetDate.split('-').map(Number);
  const prevDate = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  const mealType =
    typeof req.body?.meal_type === 'string' &&
    ['breakfast', 'lunch', 'dinner', 'snack'].includes(req.body.meal_type)
      ? req.body.meal_type
      : null;

  const sourceRows = mealType
    ? (db
        .prepare('SELECT * FROM food_logs WHERE user_id = ? AND log_date = ? AND meal_type = ?')
        .all(req.user!.id, prevDate, mealType) as Array<Record<string, unknown>>)
    : (db
        .prepare('SELECT * FROM food_logs WHERE user_id = ? AND log_date = ?')
        .all(req.user!.id, prevDate) as Array<Record<string, unknown>>);

  if (sourceRows.length === 0) {
    res.status(404).json({ error: 'No logged entries found from yesterday to copy' });
    return;
  }

  const now = new Date().toISOString();
  const insert = db.prepare(`
    INSERT INTO food_logs (
      id, user_id, log_date, meal_type, food_id, recipe_id, name, brand,
      servings, serving_label, calories, protein, carbs, fat, fiber,
      is_plant_based, is_anti_inflammatory, source, photo_path, notes, logged_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'copy', ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const r of sourceRows) {
      insert.run(
        crypto.randomUUID(),
        req.user!.id,
        targetDate,
        r.meal_type as string,
        (r.food_id as string) || null,
        (r.recipe_id as string) || null,
        r.name as string,
        (r.brand as string) || null,
        r.servings as number,
        r.serving_label as string,
        r.calories as number,
        r.protein as number,
        r.carbs as number,
        r.fat as number,
        r.fiber as number,
        r.is_plant_based as number,
        r.is_anti_inflammatory as number,
        (r.photo_path as string) || null,
        (r.notes as string) || null,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.status(201).json({ copied: sourceRows.length });
});

router.put('/habits', requireAuth, (req: AuthedRequest, res) => {
  const date = validDate(req.body?.date);
  const current = getOrCreateHabits(req.user!.id, date);

  let water_ml = current.water_ml;
  if (typeof req.body?.water_delta_ml === 'number') {
    water_ml = Math.max(0, water_ml + Math.round(req.body.water_delta_ml));
  } else if (typeof req.body?.water_ml === 'number') {
    water_ml = Math.max(0, Math.round(req.body.water_ml));
  }

  let fruits_count = current.fruits_count;
  if (typeof req.body?.fruits_delta === 'number') {
    fruits_count = Math.max(0, fruits_count + Math.round(req.body.fruits_delta));
  } else if (typeof req.body?.fruits_count === 'number') {
    fruits_count = Math.max(0, Math.round(req.body.fruits_count));
  }

  let veggies_count = current.veggies_count;
  if (typeof req.body?.veggies_delta === 'number') {
    veggies_count = Math.max(0, veggies_count + Math.round(req.body.veggies_delta));
  } else if (typeof req.body?.veggies_count === 'number') {
    veggies_count = Math.max(0, Math.round(req.body.veggies_count));
  }

  let fasting_start_at = current.fasting_start_at;
  let fasting_end_at = current.fasting_end_at;
  if (req.body?.fasting_action === 'start') {
    fasting_start_at = new Date().toISOString();
    fasting_end_at = null;
  } else if (req.body?.fasting_action === 'end') {
    fasting_end_at = new Date().toISOString();
  } else if (req.body?.fasting_action === 'reset') {
    fasting_start_at = null;
    fasting_end_at = null;
  }

  db.prepare(`
    UPDATE daily_habits SET
      water_ml = ?,
      fruits_count = ?,
      veggies_count = ?,
      fasting_start_at = ?,
      fasting_end_at = ?
    WHERE id = ?
  `).run(water_ml, fruits_count, veggies_count, fasting_start_at, fasting_end_at, current.id);

  const updated = db.prepare('SELECT * FROM daily_habits WHERE id = ?').get(current.id);
  res.json({ habits: updated });
});

export default router;
