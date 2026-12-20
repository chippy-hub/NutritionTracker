import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Droplets,
  Flame,
  Footprints,
  Leaf,
  Moon,
  Plus,
  Sun,
  Trash2,
  Watch,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { api, formatDisplayDate, shiftDateStr } from '../lib/api';
import { formatWater } from '../lib/units';
import type { DiaryResponse, MealType, User } from '../types';

interface TodayPageProps {
  user: User;
  date: string;
  onChangeDate: (d: string) => void;
  onOpenLog: (meal: MealType, mode?: 'search' | 'barcode' | 'photo' | 'voice') => void;
  onOpenWatchSetup: () => void;
  onToggleDarkMode: () => void;
  refreshSignal: number;
}

const MEAL_CONFIG: Array<{ id: MealType; label: string; emoji: string }> = [
  { id: 'breakfast', label: 'Breakfast', emoji: '🌅' },
  { id: 'lunch', label: 'Lunch', emoji: '🥗' },
  { id: 'dinner', label: 'Dinner', emoji: '🍽️' },
  { id: 'snack', label: 'Snacks', emoji: '🫐' },
];

export const TodayPage: React.FC<TodayPageProps> = ({
  user,
  date,
  onChangeDate,
  onOpenLog,
  onOpenWatchSetup,
  onToggleDarkMode,
  refreshSignal,
}) => {
  const [diary, setDiary] = useState<DiaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [nowTick, setNowTick] = useState(Date.now());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const fetchDiary = async () => {
    try {
      const res = await api<DiaryResponse>(`/api/diary?date=${date}`);
      setDiary(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDiary();
  }, [date, refreshSignal]);

  useEffect(() => {
    if (!user.fasting_enabled) return;
    const t = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(t);
  }, [user.fasting_enabled]);

  const showToast = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 2400);
  };

  const handleComboTap = async (comboId: string, name: string) => {
    await api(`/api/foods/combos/${comboId}/log`, {
      method: 'POST',
      body: JSON.stringify({ date }),
    });
    showToast(`Logged ${name}`);
    fetchDiary();
  };

  const handleHabitDelta = async (payload: Record<string, unknown>) => {
    await api('/api/diary/habits', {
      method: 'PUT',
      body: JSON.stringify({ date, ...payload }),
    });
    fetchDiary();
  };

  const handleCopyYesterday = async (mealType?: MealType) => {
    try {
      const res = await api<{ copied: number }>('/api/diary/copy-yesterday', {
        method: 'POST',
        body: JSON.stringify({ date, meal_type: mealType }),
      });
      showToast(`Copied ${res.copied} item(s) from yesterday`);
      fetchDiary();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Nothing from yesterday');
    }
  };

  const handleDeleteLog = async (id: string) => {
    await api(`/api/diary/log/${id}`, { method: 'DELETE' });
    fetchDiary();
  };

  const eaten = diary?.totals.calories || 0;
  const budget = diary?.budget.effective_calories || user.calorie_target;
  const remaining = budget - eaten;
  const pct = Math.min(1, Math.max(0, eaten / Math.max(1, budget)));
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct);

  const waterStepMl = user.unit_system === 'imperial' ? 237 : 250;
  const waterMl = diary?.habits.effective_water_ml || 0;
  const waterPct = Math.min(100, Math.round((waterMl / user.water_target_ml) * 100));

  // Fasting calculation
  const fastStart = diary?.habits.fasting_start_at
    ? new Date(diary.habits.fasting_start_at).getTime()
    : null;
  const fastEnd = diary?.habits.fasting_end_at
    ? new Date(diary.habits.fasting_end_at).getTime()
    : null;
  const isFastingActive = Boolean(fastStart && !fastEnd);
  const fastElapsedMs = fastStart ? Math.max(0, (fastEnd || nowTick) - fastStart) : 0;
  const fastHours = Math.floor(fastElapsedMs / 3600000);
  const fastMins = Math.floor((fastElapsedMs % 3600000) / 60000);

  return (
    <div className="space-y-4 pb-28">
      {/* Header */}
      <header className="flex items-center justify-between pt-1">
        <Logo size={34} />
        <div className="flex items-center gap-1.5">
          <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-full px-1 py-1 shadow-xs">
            <button
              type="button"
              onClick={() => onChangeDate(shiftDateStr(date, -1))}
              className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-bold text-slate-800 dark:text-slate-100 min-w-[78px] text-center">
              {formatDisplayDate(date)}
            </span>
            <button
              type="button"
              onClick={() => onChangeDate(shiftDateStr(date, 1))}
              className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={onToggleDarkMode}
            title="Toggle theme"
            className="p-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
          >
            {user.dark_mode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {statusMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-lg">
          {statusMsg}
        </div>
      )}

      {/* Hero Calorie Ring + Macros Card */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 shadow-sm border border-emerald-100/80 dark:border-slate-800">
        <div className="flex items-center gap-5">
          {/* Ring */}
          <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
            <svg className="w-32 h-32 -rotate-90" viewBox="0 0 132 132">
              <circle
                cx="66"
                cy="66"
                r={radius}
                strokeWidth="11"
                fill="none"
                className="stroke-emerald-100 dark:stroke-slate-800"
              />
              <circle
                cx="66"
                cy="66"
                r={radius}
                strokeWidth="11"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className={`transition-all duration-500 ${
                  remaining < 0 ? 'stroke-amber-500' : 'stroke-emerald-600'
                }`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {Math.abs(Math.round(remaining))}
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {remaining >= 0 ? 'kcal left' : 'kcal over'}
              </span>
            </div>
          </div>

          {/* Right Summary */}
          <div className="flex-1 space-y-2.5">
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Eaten</span>
              <span className="font-bold text-slate-900 dark:text-white">{eaten} kcal</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">Base Target</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {user.calorie_target} kcal
              </span>
            </div>
            {(diary?.budget.watch_bonus_calories || 0) > 0 && (
              <div className="flex justify-between text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                <span className="flex items-center gap-1">
                  <Watch className="w-3.5 h-3.5" /> Watch Bonus
                </span>
                <span>+{diary?.budget.watch_bonus_calories} kcal</span>
              </div>
            )}

            {/* Quick AI / Barcode pills */}
            <div className="pt-1 flex gap-1.5">
              <button
                type="button"
                onClick={() => onOpenLog('lunch', 'photo')}
                className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold"
              >
                📷 Photo
              </button>
              <button
                type="button"
                onClick={() => onOpenLog('lunch', 'barcode')}
                className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold"
              >
                Scan
              </button>
              <button
                type="button"
                onClick={() => onOpenLog('lunch', 'voice')}
                className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold"
              >
                🎙️ AI
              </button>
            </div>
          </div>
        </div>

        {/* Macros */}
        <div className="mt-5 grid grid-cols-3 gap-3">
          {[
            {
              label: 'Protein',
              val: diary?.totals.protein || 0,
              target: user.protein_target,
              bar: 'bg-sky-500',
            },
            {
              label: 'Carbs',
              val: diary?.totals.carbs || 0,
              target: user.carbs_target,
              bar: 'bg-amber-500',
            },
            {
              label: 'Fat',
              val: diary?.totals.fat || 0,
              target: user.fat_target,
              bar: 'bg-rose-500',
            },
          ].map((m) => {
            const mpct = Math.min(100, Math.round((m.val / Math.max(1, m.target)) * 100));
            return (
              <div key={m.label}>
                <div className="flex justify-between text-[11px] font-semibold mb-1">
                  <span className="text-slate-600 dark:text-slate-300">{m.label}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {Math.round(m.val)}/{m.target}g
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${m.bar} transition-all duration-300`}
                    style={{ width: `${mpct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1">
            <Leaf className="w-3.5 h-3.5 text-emerald-600" />
            Fiber: <strong className="text-slate-800 dark:text-slate-200">{diary?.totals.fiber || 0}g</strong> / {user.fiber_target}g
          </span>
          {user.diet_profile === 'plant_anti_inflammatory' && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold">
              Plant-Based Focus
            </span>
          )}
        </div>
      </section>

      {/* Apple Watch Strip */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl px-4 py-3 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
        {diary?.watch ? (
          <div className="flex items-center gap-4 w-full justify-between text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <Watch className="w-4 h-4 text-emerald-600" />
              <span>Watch</span>
            </div>
            <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300 font-medium">
              <span className="flex items-center gap-1">
                <Footprints className="w-3.5 h-3.5 text-sky-500" />
                {diary.watch.steps.toLocaleString()}
              </span>
              <span className="flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                {Math.round(diary.watch.active_calories)} kcal
              </span>
              <span>{Math.round(diary.watch.exercise_minutes)}m</span>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenWatchSetup}
            className="w-full flex items-center justify-between text-xs text-slate-600 dark:text-slate-300"
          >
            <span className="flex items-center gap-2 font-medium">
              <Watch className="w-4 h-4 text-emerald-600" />
              Apple Watch / Health not synced for {formatDisplayDate(date)}
            </span>
            <span className="text-emerald-600 font-semibold">Setup →</span>
          </button>
        )}
      </section>

      {/* Optional Intermittent Fasting Card */}
      {user.fasting_enabled && (
        <section className="bg-white dark:bg-slate-900 rounded-2xl px-4 py-3.5 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {isFastingActive
                  ? `Fasting: ${fastHours}h ${fastMins}m / ${user.fasting_window_hours}h`
                  : `Fasting Window (${user.fasting_window_hours}:${24 - user.fasting_window_hours})`}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isFastingActive ? 'Keep hydrating with water or black coffee' : 'Tap to begin your fast'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              handleHabitDelta({ fasting_action: isFastingActive ? 'end' : 'start' })
            }
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold ${
              isFastingActive
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                : 'bg-violet-600 text-white'
            }`}
          >
            {isFastingActive ? 'End Fast' : 'Start Fast'}
          </button>
        </section>
      )}

      {/* Daily Habits (Water + Fruits + Veggies) */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-4 border border-slate-200/70 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-600 flex items-center justify-center">
              <Droplets className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Water · {formatWater(waterMl, user.unit_system)} /{' '}
                {formatWater(user.water_target_ml, user.unit_system)}
              </div>
              <div className="w-36 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 mt-1 overflow-hidden">
                <div
                  className="h-full bg-sky-500 rounded-full transition-all"
                  style={{ width: `${waterPct}%` }}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleHabitDelta({ water_delta_ml: -waterStepMl })}
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              -
            </button>
            <button
              type="button"
              onClick={() => handleHabitDelta({ water_delta_ml: waterStepMl })}
              className="px-3 py-1.5 rounded-xl bg-sky-500 text-white text-xs font-bold"
            >
              +{user.unit_system === 'imperial' ? '8 oz' : '250 ml'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-2xl">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              🫐 Fruits {diary?.habits.fruits_count || 0}/{user.fruit_target}
            </span>
            <button
              type="button"
              onClick={() => handleHabitDelta({ fruits_delta: 1 })}
              className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center"
            >
              +
            </button>
          </div>
          <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-2xl">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              🥦 Veggies {diary?.habits.veggies_count || 0}/{user.veg_target}
            </span>
            <button
              type="button"
              onClick={() => handleHabitDelta({ veggies_delta: 1 })}
              className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>
      </section>

      {/* Pinned 1-Tap Combos */}
      {diary && diary.combos.length > 0 && (
        <section>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1 mb-2">
            1-Tap Favorites
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {diary.combos.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleComboTap(c.id, c.name)}
                className="shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-slate-800 shadow-xs text-xs font-semibold text-slate-800 dark:text-slate-100 active:scale-95 transition"
              >
                <span>{c.icon}</span>
                <span>{c.name}</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                  +{c.calories}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Meals List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Daily Meals
          </span>
          <button
            type="button"
            onClick={() => handleCopyYesterday()}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" /> Copy Yesterday
          </button>
        </div>

        {loading && !diary ? (
          <div className="p-8 text-center text-xs text-slate-400">Loading diary...</div>
        ) : (
          MEAL_CONFIG.map((m) => {
            const entries = (diary?.logs || []).filter((l) => l.meal_type === m.id);
            const mealCals = entries.reduce((sum, e) => sum + e.calories, 0);

            return (
              <div
                key={m.id}
                className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/70 dark:border-slate-800 overflow-hidden"
              >
                <div className="px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg">{m.emoji}</span>
                    <div>
                      <div className="font-bold text-sm text-slate-900 dark:text-white">
                        {m.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {Math.round(mealCals)} kcal
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {entries.length === 0 && (
                      <button
                        type="button"
                        onClick={() => handleCopyYesterday(m.id)}
                        title="Copy yesterday's meal"
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Repeat
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenLog(m.id, 'search')}
                      className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center hover:bg-emerald-100"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {entries.length > 0 && (
                  <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                    {entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                            {entry.name}
                            {Boolean(entry.is_plant_based) && (
                              <Leaf className="w-3 h-3 text-emerald-600 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {entry.serving_label} · P {Math.round(entry.protein)}g · C{' '}
                            {Math.round(entry.carbs)}g · F {Math.round(entry.fat)}g
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                            {Math.round(entry.calories)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteLog(entry.id)}
                            className="p-1 text-slate-300 hover:text-rose-500 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};
