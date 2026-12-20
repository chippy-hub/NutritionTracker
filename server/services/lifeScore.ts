import { db } from '../db.js';
import type { SafeUser } from '../types.js';

export interface LifeScorePillar {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  detail: string;
}

export interface LifeScoreResult {
  score: number;
  tier: string;
  daysLogged: number;
  streak: number;
  pillars: LifeScorePillar[];
  weeklyTips: string[];
}

function formatDateOffset(baseDateStr: string, offsetDays: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

export function getTodayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function calculateLifeScore(user: SafeUser, endDateStr?: string): LifeScoreResult {
  const end = endDateStr || getTodayDateStr();
  const dates: string[] = [];
  for (let i = 6; i >= 0; i--) {
    dates.push(formatDateOffset(end, -i));
  }
  const start = dates[0];

  const logDays = db
    .prepare(
      `SELECT log_date,
              SUM(calories) as calories,
              SUM(protein) as protein,
              SUM(fiber) as fiber,
              SUM(CASE WHEN is_plant_based = 1 THEN 1 ELSE 0 END) as plant_items,
              SUM(CASE WHEN is_anti_inflammatory = 1 THEN 1 ELSE 0 END) as anti_items,
              COUNT(*) as entry_count
       FROM food_logs
       WHERE user_id = ? AND log_date BETWEEN ? AND ?
       GROUP BY log_date`
    )
    .all(user.id, start, end) as Array<{
    log_date: string;
    calories: number;
    protein: number;
    fiber: number;
    plant_items: number;
    anti_items: number;
    entry_count: number;
  }>;

  const habitRows = db
    .prepare(
      `SELECT log_date, water_ml, fruits_count, veggies_count
       FROM daily_habits
       WHERE user_id = ? AND log_date BETWEEN ? AND ?`
    )
    .all(user.id, start, end) as Array<{
    log_date: string;
    water_ml: number;
    fruits_count: number;
    veggies_count: number;
  }>;

  const watchRows = db
    .prepare(
      `SELECT log_date, active_calories, steps, exercise_minutes, water_ml
       FROM apple_health_daily
       WHERE user_id = ? AND log_date BETWEEN ? AND ?`
    )
    .all(user.id, start, end) as Array<{
    log_date: string;
    active_calories: number;
    steps: number;
    exercise_minutes: number;
    water_ml: number;
  }>;

  const logMap = new Map(logDays.map((r) => [r.log_date, r]));
  const habitMap = new Map(habitRows.map((r) => [r.log_date, r]));
  const watchMap = new Map(watchRows.map((r) => [r.log_date, r]));

  let calScoreSum = 0;
  let macroScoreSum = 0;
  let waterScoreSum = 0;
  let produceScoreSum = 0;
  let activeDays = 0;
  let daysLogged = 0;

  for (const d of dates) {
    const log = logMap.get(d);
    const habit = habitMap.get(d);
    const watch = watchMap.get(d);

    if (log && log.entry_count > 0) {
      daysLogged++;
      const watchBonus = watch
        ? Math.round((watch.active_calories * user.add_watch_calories_pct) / 100)
        : 0;
      const budget = Math.max(1200, user.calorie_target + watchBonus);
      const ratio = log.calories / budget;
      const diff = Math.abs(1 - ratio);
      const dayCal = diff <= 0.12 ? 1 : diff <= 0.25 ? 0.72 : diff <= 0.4 ? 0.4 : 0.15;
      calScoreSum += dayCal;

      const proteinRatio = Math.min(1, log.protein / Math.max(40, user.protein_target));
      const fiberRatio = Math.min(1, log.fiber / Math.max(15, user.fiber_target));
      macroScoreSum += proteinRatio * 0.65 + fiberRatio * 0.35;
    }

    const effectiveWater = Math.max(habit?.water_ml || 0, watch?.water_ml || 0);
    waterScoreSum += Math.min(1, effectiveWater / Math.max(1000, user.water_target_ml));

    const fruitTarget = Math.max(1, user.fruit_target);
    const vegTarget = Math.max(1, user.veg_target);
    const produceRatio =
      (Math.min(1, (habit?.fruits_count || 0) / fruitTarget) +
        Math.min(1, (habit?.veggies_count || 0) / vegTarget)) /
      2;
    const plantBonus = log && (log.plant_items > 0 || log.anti_items > 0) ? 0.2 : 0;
    produceScoreSum += Math.min(1, produceRatio + plantBonus);

    if (
      watch &&
      (watch.steps >= 7000 || watch.active_calories >= 350 || watch.exercise_minutes >= 30)
    ) {
      activeDays += 1;
    } else if (watch && (watch.steps >= 4000 || watch.active_calories >= 180)) {
      activeDays += 0.5;
    }
  }

  const calScore = Math.round((calScoreSum / 7) * 25);
  const macroScore = Math.round((macroScoreSum / 7) * 20);
  const waterScore = Math.round((waterScoreSum / 7) * 15);
  const produceScore = Math.round((produceScoreSum / 7) * 15);
  const consistencyScore = Math.round((daysLogged / 7) * 15);
  const activityScore = Math.round((activeDays / 7) * 10);

  const totalScore = Math.min(
    100,
    calScore + macroScore + waterScore + produceScore + consistencyScore + activityScore
  );

  // Calculate consecutive logging streak ending today or yesterday
  const allLoggedDates = db
    .prepare(
      `SELECT DISTINCT log_date FROM food_logs WHERE user_id = ? ORDER BY log_date DESC LIMIT 90`
    )
    .all(user.id) as Array<{ log_date: string }>;
  const loggedSet = new Set(allLoggedDates.map((r) => r.log_date));
  let streak = 0;
  let cursor = loggedSet.has(end) ? 0 : -1;
  while (loggedSet.has(formatDateOffset(end, cursor))) {
    streak++;
    cursor--;
  }

  const tier =
    totalScore >= 85
      ? 'Thriving'
      : totalScore >= 70
      ? 'Strong Momentum'
      : totalScore >= 50
      ? 'Building Habits'
      : daysLogged === 0
      ? 'Ready to Start'
      : 'Getting Started';

  const pillars: LifeScorePillar[] = [
    {
      key: 'calories',
      label: 'Calorie Alignment',
      score: calScore,
      maxScore: 25,
      detail: `${daysLogged}/7 days tracked vs target`,
    },
    {
      key: 'macros',
      label: 'Protein & Fiber',
      score: macroScore,
      maxScore: 20,
      detail: `Target ${user.protein_target}g protein · ${user.fiber_target}g fiber`,
    },
    {
      key: 'water',
      label: 'Hydration',
      score: waterScore,
      maxScore: 15,
      detail: `Goal ${Math.round(user.water_target_ml / 29.57)} oz/day`,
    },
    {
      key: 'produce',
      label: 'Produce & Plant Power',
      score: produceScore,
      maxScore: 15,
      detail: `${user.fruit_target} fruits + ${user.veg_target} veggies/day`,
    },
    {
      key: 'consistency',
      label: 'Logging Consistency',
      score: consistencyScore,
      maxScore: 15,
      detail: `${streak}-day active streak`,
    },
    {
      key: 'activity',
      label: 'Apple Watch Activity',
      score: activityScore,
      maxScore: 10,
      detail: watchRows.length > 0 ? `${watchRows.length} days synced` : 'Connect Apple Health',
    },
  ];

  const weeklyTips: string[] = [];
  if (daysLogged < 4) {
    weeklyTips.push('Pin your daily go-tos (like morning Huel or smoothies) for 1-tap logging.');
  }
  if (waterScore < 10) {
    weeklyTips.push('Tap +8 oz water on the Today screen whenever you refill your bottle.');
  }
  if (produceScore < 10) {
    weeklyTips.push(
      user.diet_profile === 'plant_anti_inflammatory'
        ? 'Add wild blueberries, spinach, or ginger to boost anti-inflammatory produce points.'
        : 'Aim for 1 extra serving of colorful veggies or berries each day.'
    );
  }
  if (watchRows.length === 0) {
    weeklyTips.push('Connect Apple Health in Profile to pull Apple Watch steps and active calories.');
  }
  if (weeklyTips.length === 0) {
    weeklyTips.push('Awesome consistency this week — keep hitting your protein and produce goals!');
  }

  return {
    score: totalScore,
    tier,
    daysLogged,
    streak,
    pillars,
    weeklyTips,
  };
}

export interface WeightPoint {
  id: string;
  log_date: string;
  weight_kg: number;
  trend_kg: number;
  body_fat_pct: number | null;
  waist_cm: number | null;
  source: string;
}

export function calculateWeightTrend(
  rows: Array<{
    id: string;
    log_date: string;
    weight_kg: number | null;
    body_fat_pct: number | null;
    waist_cm: number | null;
    source: string;
  }>
): WeightPoint[] {
  const valid = rows
    .filter((r): r is typeof r & { weight_kg: number } => typeof r.weight_kg === 'number' && r.weight_kg > 0)
    .sort((a, b) => a.log_date.localeCompare(b.log_date));

  if (valid.length === 0) return [];

  // Exponential moving average (~7-day smoothing like Happy Scale / MacroFactor)
  const alpha = 0.25;
  let ema = valid[0].weight_kg;
  return valid.map((pt, idx) => {
    ema = idx === 0 ? pt.weight_kg : alpha * pt.weight_kg + (1 - alpha) * ema;
    return {
      id: pt.id,
      log_date: pt.log_date,
      weight_kg: Math.round(pt.weight_kg * 100) / 100,
      trend_kg: Math.round(ema * 100) / 100,
      body_fat_pct: pt.body_fat_pct,
      waist_cm: pt.waist_cm,
      source: pt.source,
    };
  });
}
