import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';
import {
  calculateLifeScore,
  calculateWeightTrend,
  getTodayDateStr,
} from '../services/lifeScore.js';
import { sanitizeUser, type UserRow } from '../types.js';

const router = Router();

router.get('/overview', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const today =
    typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
      ? req.query.date
      : getTodayDateStr();

  const lifeScore = calculateLifeScore(req.user!, today);

  const rawMeasurements = db
    .prepare(
      `SELECT id, log_date, weight_kg, body_fat_pct, waist_cm, hips_cm, chest_cm, source, notes
       FROM body_measurements
       WHERE user_id = ?
       ORDER BY log_date DESC, created_at DESC
       LIMIT 90`
    )
    .all(uid) as Array<{
    id: string;
    log_date: string;
    weight_kg: number | null;
    body_fat_pct: number | null;
    waist_cm: number | null;
    hips_cm: number | null;
    chest_cm: number | null;
    source: string;
    notes: string | null;
  }>;

  const weightTrend = calculateWeightTrend(rawMeasurements);

  const calorieHistory = db
    .prepare(
      `SELECT log_date,
              ROUND(SUM(calories)) as calories,
              ROUND(SUM(protein), 1) as protein,
              ROUND(SUM(carbs), 1) as carbs,
              ROUND(SUM(fat), 1) as fat,
              ROUND(SUM(fiber), 1) as fiber
       FROM food_logs
       WHERE user_id = ?
       GROUP BY log_date
       ORDER BY log_date DESC
       LIMIT 14`
    )
    .all(uid);

  const watchHistory = db
    .prepare(
      `SELECT log_date, active_calories, basal_calories, steps, exercise_minutes, resting_hr, sleep_hours, synced_at
       FROM apple_health_daily
       WHERE user_id = ?
       ORDER BY log_date DESC
       LIMIT 14`
    )
    .all(uid);

  // Opt-in Group Cheers (never shows weights or calories, only Life Score + streak)
  const optedUsers = db
    .prepare('SELECT * FROM users WHERE share_life_score = 1')
    .all() as unknown as UserRow[];

  const groupCheers = optedUsers.map((u) => {
    const safe = sanitizeUser(u);
    const ls = safe.id === uid ? lifeScore : calculateLifeScore(safe, today);
    return {
      id: safe.id,
      name: safe.name,
      isMe: safe.id === uid,
      score: ls.score,
      tier: ls.tier,
      streak: ls.streak,
      diet_profile: safe.diet_profile,
    };
  });

  res.json({
    lifeScore,
    weightTrend,
    measurements: rawMeasurements,
    calorieHistory: (calorieHistory as Array<Record<string, unknown>>).reverse(),
    watchHistory: (watchHistory as Array<Record<string, unknown>>).reverse(),
    groupCheers,
  });
});

const measurementSchema = z.object({
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  weight_kg: z.number().min(25).max(350).nullable().optional(),
  body_fat_pct: z.number().min(3).max(70).nullable().optional(),
  waist_cm: z.number().min(40).max(200).nullable().optional(),
  hips_cm: z.number().min(40).max(220).nullable().optional(),
  chest_cm: z.number().min(40).max(220).nullable().optional(),
  notes: z.string().max(200).nullable().optional(),
});

router.post('/measurements', requireAuth, (req: AuthedRequest, res) => {
  const parsed = measurementSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid measurement' });
    return;
  }

  const d = parsed.data;
  if (
    d.weight_kg == null &&
    d.body_fat_pct == null &&
    d.waist_cm == null &&
    d.hips_cm == null &&
    d.chest_cm == null
  ) {
    res.status(400).json({ error: 'Enter at least one measurement value' });
    return;
  }

  const id = crypto.randomUUID();
  const logDate = d.log_date || getTodayDateStr();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO body_measurements (
      id, user_id, log_date, weight_kg, body_fat_pct, waist_cm, hips_cm, chest_cm, source, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)
  `).run(
    id,
    req.user!.id,
    logDate,
    d.weight_kg ?? null,
    d.body_fat_pct ?? null,
    d.waist_cm ?? null,
    d.hips_cm ?? null,
    d.chest_cm ?? null,
    d.notes?.trim() || null,
    now
  );

  const created = db.prepare('SELECT * FROM body_measurements WHERE id = ?').get(id);
  res.status(201).json({ measurement: created });
});

router.delete('/measurements/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM body_measurements WHERE id = ? AND user_id = ?').run(
    String(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

export default router;
