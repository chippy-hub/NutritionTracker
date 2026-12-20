import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { db } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';
import { sanitizeUser, type UserRow } from '../types.js';

const router = Router();

function extractSyncToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers['x-sync-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

function findUserBySyncToken(token: string | null): UserRow | undefined {
  if (!token) return undefined;
  return db
    .prepare('SELECT * FROM users WHERE health_sync_token = ?')
    .get(token) as UserRow | undefined;
}

function toDateStr(raw: unknown): string {
  if (typeof raw === 'string') {
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

interface DayAccumulator {
  active_calories: number;
  basal_calories: number;
  steps: number;
  exercise_minutes: number;
  resting_hr: number | null;
  sleep_hours: number | null;
  water_ml: number;
  weight_kg: number | null;
  body_fat_pct: number | null;
  workouts: Array<{ name: string; duration_min: number; calories: number }>;
}

function getBucket(map: Map<string, DayAccumulator>, date: string): DayAccumulator {
  let b = map.get(date);
  if (!b) {
    b = {
      active_calories: 0,
      basal_calories: 0,
      steps: 0,
      exercise_minutes: 0,
      resting_hr: null,
      sleep_hours: null,
      water_ml: 0,
      weight_kg: null,
      body_fat_pct: null,
      workouts: [],
    };
    map.set(date, b);
  }
  return b;
}

function processApplePayload(userId: string, body: Record<string, unknown>) {
  const days = new Map<string, DayAccumulator>();

  // 1. Health Auto Export JSON format: { data: { metrics: [...], workouts: [...] } }
  const dataObj = (body.data && typeof body.data === 'object'
    ? body.data
    : body) as Record<string, unknown>;

  if (Array.isArray(dataObj.metrics)) {
    for (const metric of dataObj.metrics as Array<{
      name?: string;
      units?: string;
      data?: Array<{
        date?: string;
        qty?: number;
        Avg?: number;
        totalSleep?: number;
        asleep?: number;
      }>;
    }>) {
      const name = (metric.name || '').toLowerCase();
      const units = (metric.units || '').toLowerCase();
      for (const pt of metric.data || []) {
        const d = toDateStr(pt.date);
        const bucket = getBucket(days, d);
        const val = Number(pt.qty ?? pt.Avg ?? pt.totalSleep ?? pt.asleep ?? 0);
        if (!Number.isFinite(val)) continue;

        if (name.includes('active_energy') || name === 'active energy') {
          bucket.active_calories += units.includes('kj') ? val / 4.184 : val;
        } else if (name.includes('basal_energy') || name.includes('resting_energy')) {
          bucket.basal_calories += units.includes('kj') ? val / 4.184 : val;
        } else if (name.includes('step_count') || name === 'steps') {
          bucket.steps += Math.round(val);
        } else if (name.includes('apple_exercise_time') || name.includes('exercise')) {
          bucket.exercise_minutes += val;
        } else if (name.includes('resting_heart_rate')) {
          bucket.resting_hr = Math.round(val);
        } else if (name.includes('sleep')) {
          bucket.sleep_hours = units.includes('min') ? val / 60 : val;
        } else if (name.includes('dietary_water') || name.includes('water')) {
          const ml = units.includes('oz') ? val * 29.5735 : units === 'l' ? val * 1000 : val;
          bucket.water_ml += Math.round(ml);
        } else if (name.includes('weight') || name.includes('body_mass')) {
          bucket.weight_kg = units.includes('lb') ? val * 0.453592 : val;
        } else if (name.includes('body_fat')) {
          bucket.body_fat_pct = val <= 1 ? val * 100 : val;
        }
      }
    }
  }

  if (Array.isArray(dataObj.workouts)) {
    for (const w of dataObj.workouts as Array<{
      name?: string;
      start?: string;
      duration?: number;
      activeEnergyBurned?: { qty?: number; units?: string } | number;
      calories?: number;
      duration_min?: number;
    }>) {
      const d = toDateStr(w.start);
      const bucket = getBucket(days, d);
      const durationMin =
        typeof w.duration_min === 'number'
          ? w.duration_min
          : typeof w.duration === 'number'
          ? w.duration > 180
            ? Math.round(w.duration / 60)
            : Math.round(w.duration)
          : 0;
      const kcal =
        typeof w.calories === 'number'
          ? w.calories
          : typeof w.activeEnergyBurned === 'number'
          ? w.activeEnergyBurned
          : Number(w.activeEnergyBurned?.qty || 0);
      bucket.workouts.push({
        name: w.name || 'Apple Watch Workout',
        duration_min: durationMin,
        calories: Math.round(kcal),
      });
    }
  }

  // 2. Flat Apple Shortcut JSON format
  const hasFlatFields =
    body.active_calories !== undefined ||
    body.steps !== undefined ||
    body.exercise_minutes !== undefined ||
    body.basal_calories !== undefined ||
    body.weight_lbs !== undefined ||
    body.weight_kg !== undefined ||
    body.water_oz !== undefined ||
    body.water_ml !== undefined;

  if (hasFlatFields) {
    const d = toDateStr(body.date);
    const bucket = getBucket(days, d);
    if (typeof body.active_calories === 'number') {
      bucket.active_calories = Math.max(bucket.active_calories, body.active_calories);
    }
    if (typeof body.basal_calories === 'number') {
      bucket.basal_calories = Math.max(bucket.basal_calories, body.basal_calories);
    }
    if (typeof body.steps === 'number') {
      bucket.steps = Math.max(bucket.steps, Math.round(body.steps));
    }
    if (typeof body.exercise_minutes === 'number') {
      bucket.exercise_minutes = Math.max(bucket.exercise_minutes, body.exercise_minutes);
    }
    if (typeof body.resting_hr === 'number') {
      bucket.resting_hr = body.resting_hr;
    }
    if (typeof body.sleep_hours === 'number') {
      bucket.sleep_hours = body.sleep_hours;
    }
    if (typeof body.water_ml === 'number') {
      bucket.water_ml = Math.max(bucket.water_ml, Math.round(body.water_ml));
    } else if (typeof body.water_oz === 'number') {
      bucket.water_ml = Math.max(bucket.water_ml, Math.round(body.water_oz * 29.5735));
    }
    if (typeof body.weight_kg === 'number' && body.weight_kg > 20) {
      bucket.weight_kg = body.weight_kg;
    } else if (typeof body.weight_lbs === 'number' && body.weight_lbs > 40) {
      bucket.weight_kg = body.weight_lbs * 0.453592;
    }
    if (typeof body.body_fat_pct === 'number' && body.body_fat_pct > 2) {
      bucket.body_fat_pct = body.body_fat_pct;
    }
  }

  const now = new Date().toISOString();
  const syncedDates: string[] = [];

  const upsertWatch = db.prepare(`
    INSERT INTO apple_health_daily (
      id, user_id, log_date, active_calories, basal_calories, steps,
      exercise_minutes, resting_hr, sleep_hours, water_ml, workouts_json, synced_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, log_date) DO UPDATE SET
      active_calories = CASE WHEN excluded.active_calories > 0 THEN excluded.active_calories ELSE apple_health_daily.active_calories END,
      basal_calories = CASE WHEN excluded.basal_calories > 0 THEN excluded.basal_calories ELSE apple_health_daily.basal_calories END,
      steps = CASE WHEN excluded.steps > 0 THEN excluded.steps ELSE apple_health_daily.steps END,
      exercise_minutes = CASE WHEN excluded.exercise_minutes > 0 THEN excluded.exercise_minutes ELSE apple_health_daily.exercise_minutes END,
      resting_hr = COALESCE(excluded.resting_hr, apple_health_daily.resting_hr),
      sleep_hours = COALESCE(excluded.sleep_hours, apple_health_daily.sleep_hours),
      water_ml = CASE WHEN excluded.water_ml > 0 THEN excluded.water_ml ELSE apple_health_daily.water_ml END,
      workouts_json = CASE WHEN excluded.workouts_json != '[]' THEN excluded.workouts_json ELSE apple_health_daily.workouts_json END,
      synced_at = excluded.synced_at
  `);

  db.exec('BEGIN');
  try {
    for (const [dateStr, b] of days.entries()) {
      syncedDates.push(dateStr);
      upsertWatch.run(
        crypto.randomUUID(),
        userId,
        dateStr,
        Math.round(b.active_calories),
        Math.round(b.basal_calories),
        Math.round(b.steps),
        Math.round(b.exercise_minutes),
        b.resting_hr,
        b.sleep_hours ? Math.round(b.sleep_hours * 10) / 10 : null,
        Math.round(b.water_ml),
        JSON.stringify(b.workouts),
        now
      );

      if (b.weight_kg !== null && b.weight_kg > 20) {
        const existingAppleWeight = db
          .prepare(
            "SELECT id FROM body_measurements WHERE user_id = ? AND log_date = ? AND source = 'apple_health'"
          )
          .get(userId, dateStr) as { id: string } | undefined;
        if (existingAppleWeight) {
          db.prepare(
            'UPDATE body_measurements SET weight_kg = ?, body_fat_pct = COALESCE(?, body_fat_pct) WHERE id = ?'
          ).run(
            Math.round(b.weight_kg * 100) / 100,
            b.body_fat_pct ? Math.round(b.body_fat_pct * 10) / 10 : null,
            existingAppleWeight.id
          );
        } else {
          db.prepare(`
            INSERT INTO body_measurements (
              id, user_id, log_date, weight_kg, body_fat_pct, source, notes, created_at
            ) VALUES (?, ?, ?, ?, ?, 'apple_health', 'Synced from Apple Health', ?)
          `).run(
            crypto.randomUUID(),
            userId,
            dateStr,
            Math.round(b.weight_kg * 100) / 100,
            b.body_fat_pct ? Math.round(b.body_fat_pct * 10) / 10 : null,
            now
          );
        }
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { syncedDates, daysProcessed: syncedDates.length };
}

// Public webhook endpoint authenticated via user's private health_sync_token
router.post('/apple', (req, res) => {
  const token = extractSyncToken(req);
  const userRow = findUserBySyncToken(token);
  if (!userRow) {
    res.status(401).json({ error: 'Invalid or missing Apple Health sync token' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
    string,
    unknown
  >;
  const result = processApplePayload(userRow.id, body);
  res.json({
    ok: true,
    user: userRow.name,
    ...result,
  });
});

// 2-way write-back endpoint for Apple Shortcuts to log Cal-Track intake back into Apple Health
router.get('/summary', (req, res) => {
  const token = extractSyncToken(req);
  const userRow = findUserBySyncToken(token);
  if (!userRow) {
    res.status(401).json({ error: 'Invalid or missing Apple Health sync token' });
    return;
  }

  const date = toDateStr(req.query.date);
  const totals = db
    .prepare(
      `SELECT COALESCE(SUM(calories), 0) as calories,
              COALESCE(SUM(protein), 0) as protein,
              COALESCE(SUM(carbs), 0) as carbs,
              COALESCE(SUM(fat), 0) as fat,
              COALESCE(SUM(fiber), 0) as fiber
       FROM food_logs WHERE user_id = ? AND log_date = ?`
    )
    .get(userRow.id, date) as {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
  };

  const habits = db
    .prepare('SELECT water_ml FROM daily_habits WHERE user_id = ? AND log_date = ?')
    .get(userRow.id, date) as { water_ml: number } | undefined;

  res.json({
    date,
    calories: Math.round(totals.calories),
    protein_g: Math.round(totals.protein),
    carbs_g: Math.round(totals.carbs),
    fat_g: Math.round(totals.fat),
    fiber_g: Math.round(totals.fiber),
    water_ml: habits?.water_ml || 0,
    water_oz: Math.round(((habits?.water_ml || 0) / 29.5735) * 10) / 10,
  });
});

router.get('/status', requireAuth, (req: AuthedRequest, res) => {
  const recent = db
    .prepare(
      `SELECT log_date, active_calories, basal_calories, steps, exercise_minutes, resting_hr, sleep_hours, workouts_json, synced_at
       FROM apple_health_daily
       WHERE user_id = ?
       ORDER BY log_date DESC
       LIMIT 7`
    )
    .all(req.user!.id);

  const lastSyncRow = db
    .prepare('SELECT MAX(synced_at) as last_synced FROM apple_health_daily WHERE user_id = ?')
    .get(req.user!.id) as { last_synced: string | null };

  res.json({
    syncToken: req.user!.health_sync_token,
    lastSyncedAt: lastSyncRow?.last_synced || null,
    recent,
  });
});

router.post('/regenerate-token', requireAuth, (req: AuthedRequest, res) => {
  const newToken = crypto.randomBytes(24).toString('hex');
  db.prepare('UPDATE users SET health_sync_token = ? WHERE id = ?').run(
    newToken,
    req.user!.id
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as unknown as UserRow;
  res.json({ user: sanitizeUser(updated), syncToken: newToken });
});

// Lets the user verify Apple Watch sync UI end-to-end
router.post('/test', requireAuth, (req: AuthedRequest, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const samplePayload = {
    date: today,
    active_calories: 420,
    basal_calories: 1650,
    steps: 8450,
    exercise_minutes: 38,
    resting_hr: 58,
    sleep_hours: 7.4,
    workouts: [{ name: 'Outdoor Walk', duration_min: 38, calories: 245 }],
  };
  const result = processApplePayload(req.user!.id, samplePayload);
  res.json({ ok: true, ...result, sample: samplePayload });
});

export default router;
