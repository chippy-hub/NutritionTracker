import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, getAppSetting, setAppSetting } from '../db.js';
import { requireAuth, requireAdmin, type AuthedRequest } from '../auth.js';
import { sanitizeUser, type DietProfile, type GoalType, type UserRow } from '../types.js';
import { getOpenRouterConfig } from '../services/openrouter.js';

const router = Router();

const updateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  onboarded: z.boolean().optional(),
  diet_profile: z
    .enum(['balanced', 'plant_anti_inflammatory', 'high_protein', 'mediterranean', 'keto'])
    .optional(),
  goal_type: z.enum(['lose', 'maintain', 'gain']).optional(),
  calorie_target: z.number().int().min(1000).max(6000).optional(),
  protein_target: z.number().int().min(30).max(400).optional(),
  carbs_target: z.number().int().min(15).max(700).optional(),
  fat_target: z.number().int().min(20).max(300).optional(),
  fiber_target: z.number().int().min(10).max(120).optional(),
  water_target_ml: z.number().int().min(1000).max(6000).optional(),
  fruit_target: z.number().int().min(0).max(10).optional(),
  veg_target: z.number().int().min(0).max(15).optional(),
  activity_level: z.enum(['sedentary', 'light', 'moderate', 'active', 'athlete']).optional(),
  add_watch_calories_pct: z.number().int().min(0).max(100).optional(),
  fasting_enabled: z.boolean().optional(),
  fasting_window_hours: z.number().int().min(12).max(22).optional(),
  unit_system: z.enum(['imperial', 'metric']).optional(),
  height_cm: z.number().min(100).max(240).nullable().optional(),
  birth_year: z.number().int().min(1920).max(2015).nullable().optional(),
  sex: z.enum(['male', 'female', 'other']).nullable().optional(),
  share_life_score: z.boolean().optional(),
  dark_mode: z.boolean().optional(),
});

router.put('/', requireAuth, (req: AuthedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
    return;
  }

  const d = parsed.data;
  const current = req.userRow!;

  db.prepare(`
    UPDATE users SET
      name = ?,
      onboarded = ?,
      diet_profile = ?,
      goal_type = ?,
      calorie_target = ?,
      protein_target = ?,
      carbs_target = ?,
      fat_target = ?,
      fiber_target = ?,
      water_target_ml = ?,
      fruit_target = ?,
      veg_target = ?,
      activity_level = ?,
      add_watch_calories_pct = ?,
      fasting_enabled = ?,
      fasting_window_hours = ?,
      unit_system = ?,
      height_cm = ?,
      birth_year = ?,
      sex = ?,
      share_life_score = ?,
      dark_mode = ?
    WHERE id = ?
  `).run(
    d.name?.trim() ?? current.name,
    d.onboarded !== undefined ? (d.onboarded ? 1 : 0) : current.onboarded,
    d.diet_profile ?? current.diet_profile,
    d.goal_type ?? current.goal_type,
    d.calorie_target ?? current.calorie_target,
    d.protein_target ?? current.protein_target,
    d.carbs_target ?? current.carbs_target,
    d.fat_target ?? current.fat_target,
    d.fiber_target ?? current.fiber_target,
    d.water_target_ml ?? current.water_target_ml,
    d.fruit_target ?? current.fruit_target,
    d.veg_target ?? current.veg_target,
    d.activity_level ?? current.activity_level,
    d.add_watch_calories_pct ?? current.add_watch_calories_pct,
    d.fasting_enabled !== undefined ? (d.fasting_enabled ? 1 : 0) : current.fasting_enabled,
    d.fasting_window_hours ?? current.fasting_window_hours,
    d.unit_system ?? current.unit_system,
    d.height_cm !== undefined ? d.height_cm : current.height_cm,
    d.birth_year !== undefined ? d.birth_year : current.birth_year,
    d.sex !== undefined ? d.sex : current.sex,
    d.share_life_score !== undefined ? (d.share_life_score ? 1 : 0) : current.share_life_score,
    d.dark_mode !== undefined ? (d.dark_mode ? 1 : 0) : current.dark_mode,
    current.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id) as unknown as UserRow;
  res.json({ user: sanitizeUser(updated) });
});

const calcSchema = z.object({
  weight_kg: z.number().min(30).max(300),
  height_cm: z.number().min(100).max(240),
  age: z.number().int().min(14).max(100),
  sex: z.enum(['male', 'female', 'other']),
  activity_level: z.enum(['sedentary', 'light', 'moderate', 'active', 'athlete']),
  goal_type: z.enum(['lose', 'maintain', 'gain']),
  diet_profile: z.enum([
    'balanced',
    'plant_anti_inflammatory',
    'high_protein',
    'mediterranean',
    'keto',
  ]),
});

export function computeMacroTargets(input: {
  weight_kg: number;
  height_cm: number;
  age: number;
  sex: 'male' | 'female' | 'other';
  activity_level: string;
  goal_type: GoalType;
  diet_profile: DietProfile;
}) {
  const sexOffset = input.sex === 'male' ? 5 : input.sex === 'female' ? -161 : -78;
  const bmr = 10 * input.weight_kg + 6.25 * input.height_cm - 5 * input.age + sexOffset;

  const multMap: Record<string, number> = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    athlete: 1.9,
  };
  const tdee = bmr * (multMap[input.activity_level] || 1.55);

  const goalDelta = input.goal_type === 'lose' ? -450 : input.goal_type === 'gain' ? 300 : 0;
  const calorie_target = Math.max(1200, Math.round((tdee + goalDelta) / 10) * 10);

  // Macro percentages (Protein / Carbs / Fat)
  const splits: Record<DietProfile, [number, number, number, number]> = {
    balanced: [0.25, 0.45, 0.3, 30],
    plant_anti_inflammatory: [0.22, 0.5, 0.28, 38],
    high_protein: [0.35, 0.38, 0.27, 32],
    mediterranean: [0.22, 0.43, 0.35, 34],
    keto: [0.25, 0.08, 0.67, 25],
  };

  const [pPct, cPct, fPct, fiber_target] = splits[input.diet_profile];
  const protein_target = Math.round((calorie_target * pPct) / 4);
  const carbs_target = Math.round((calorie_target * cPct) / 4);
  const fat_target = Math.round((calorie_target * fPct) / 9);
  const water_target_ml = Math.round(Math.max(2000, Math.min(4000, input.weight_kg * 33)) / 50) * 50;

  return {
    calorie_target,
    protein_target,
    carbs_target,
    fat_target,
    fiber_target,
    water_target_ml,
    fruit_target: input.diet_profile === 'keto' ? 1 : 2,
    veg_target: input.diet_profile === 'plant_anti_inflammatory' ? 4 : 3,
  };
}

router.post('/calculate-targets', requireAuth, (req, res) => {
  const parsed = calcSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid body stats for target calculation' });
    return;
  }
  res.json(computeMacroTargets(parsed.data));
});

// Household endpoints
router.get('/household', requireAuth, (req: AuthedRequest, res) => {
  if (!req.user!.household_id) {
    res.json({ household: null, members: [] });
    return;
  }
  const household = db
    .prepare('SELECT id, name, join_code, created_at FROM households WHERE id = ?')
    .get(req.user!.household_id);
  const members = db
    .prepare('SELECT id, name, diet_profile FROM users WHERE household_id = ?')
    .all(req.user!.household_id);
  res.json({ household, members });
});

router.post('/household/create', requireAuth, (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'Household name is required' });
    return;
  }
  const id = crypto.randomUUID();
  const joinCode = `HOME-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare(
      'INSERT INTO households (id, name, join_code, created_by, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, name.slice(0, 60), joinCode, req.user!.id, now);
    db.prepare('UPDATE users SET household_id = ? WHERE id = ?').run(id, req.user!.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
  res.status(201).json({
    household: { id, name: name.slice(0, 60), join_code: joinCode, created_at: now },
    user: sanitizeUser(updated),
  });
});

router.post('/household/join', requireAuth, (req: AuthedRequest, res) => {
  const code = typeof req.body?.joinCode === 'string' ? req.body.joinCode.trim().toUpperCase() : '';
  if (!code) {
    res.status(400).json({ error: 'Join code is required' });
    return;
  }
  const household = db
    .prepare('SELECT id, name, join_code, created_at FROM households WHERE join_code = ?')
    .get(code) as { id: string; name: string; join_code: string; created_at: string } | undefined;

  if (!household) {
    res.status(404).json({ error: 'Household not found for that code' });
    return;
  }

  db.prepare('UPDATE users SET household_id = ? WHERE id = ?').run(household.id, req.user!.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
  res.json({ household, user: sanitizeUser(updated) });
});

router.post('/household/leave', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE users SET household_id = NULL WHERE id = ?').run(req.user!.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
  res.json({ user: sanitizeUser(updated) });
});

// Admin AI Settings
router.get('/ai-settings', requireAuth, requireAdmin, (_req, res) => {
  const { apiKey, model } = getOpenRouterConfig();
  const masked = apiKey
    ? `${apiKey.slice(0, 8)}...${apiKey.slice(-4)}`
    : null;
  const fromEnv = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  res.json({ configured: Boolean(apiKey), maskedKey: masked, model, fromEnv });
});

router.put('/ai-settings', requireAuth, requireAdmin, (req, res) => {
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : undefined;
  const model = typeof req.body?.model === 'string' ? req.body.model.trim() : undefined;

  if (apiKey !== undefined) {
    if (apiKey === '') {
      db.prepare("DELETE FROM app_settings WHERE key = 'openrouter_api_key'").run();
    } else {
      setAppSetting('openrouter_api_key', apiKey);
    }
  }
  if (model) {
    setAppSetting('openrouter_model', model);
  }

  const cfg = getOpenRouterConfig();
  res.json({
    configured: Boolean(cfg.apiKey),
    maskedKey: cfg.apiKey ? `${cfg.apiKey.slice(0, 8)}...${cfg.apiKey.slice(-4)}` : null,
    model: cfg.model,
    storedInDb: Boolean(getAppSetting('openrouter_api_key')),
  });
});

// Personal Data Export
router.get('/export', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const payload = {
    exportedAt: new Date().toISOString(),
    user: req.user,
    foodLogs: db.prepare('SELECT * FROM food_logs WHERE user_id = ? ORDER BY log_date DESC').all(uid),
    dailyHabits: db.prepare('SELECT * FROM daily_habits WHERE user_id = ? ORDER BY log_date DESC').all(uid),
    measurements: db
      .prepare('SELECT * FROM body_measurements WHERE user_id = ? ORDER BY log_date DESC')
      .all(uid),
    appleHealthDaily: db
      .prepare('SELECT * FROM apple_health_daily WHERE user_id = ? ORDER BY log_date DESC')
      .all(uid),
    savedCombos: db.prepare('SELECT * FROM saved_combos WHERE user_id = ?').all(uid),
    recipes: db.prepare('SELECT * FROM recipes WHERE user_id = ?').all(uid),
  };

  res.setHeader('Content-Disposition', 'attachment; filename="cal-track-export.json"');
  res.json(payload);
});

export default router;
