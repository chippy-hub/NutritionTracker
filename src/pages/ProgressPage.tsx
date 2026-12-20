import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Flame,
  Footprints,
  Plus,
  Scale,
  TrendingDown,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatWeight, kgToLbs, lbsToKg } from '../lib/units';
import type { ProgressOverview, User } from '../types';

interface ProgressPageProps {
  user: User;
  date: string;
}

export const ProgressPage: React.FC<ProgressPageProps> = ({ user, date }) => {
  const [data, setData] = useState<ProgressOverview | null>(null);
  const [showLogWeight, setShowLogWeight] = useState(false);
  const [weightInput, setWeightInput] = useState('');
  const [bodyFatInput, setBodyFatInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [saving, setSaving] = useState(false);

  const load = () => {
    api<ProgressOverview>(`/api/progress/overview?date=${date}`)
      .then(setData)
      .catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, [date]);

  const handleSaveMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const wNum = Number(weightInput);
      const weightKg =
        wNum > 0
          ? user.unit_system === 'imperial'
            ? lbsToKg(wNum)
            : wNum
          : null;
      const bf = Number(bodyFatInput) > 0 ? Number(bodyFatInput) : null;
      const waist =
        Number(waistInput) > 0
          ? user.unit_system === 'imperial'
            ? Math.round(Number(waistInput) * 2.54 * 10) / 10
            : Number(waistInput)
          : null;

      await api('/api/progress/measurements', {
        method: 'POST',
        body: JSON.stringify({
          log_date: date,
          weight_kg: weightKg,
          body_fat_pct: bf,
          waist_cm: waist,
        }),
      });
      setShowLogWeight(false);
      setWeightInput('');
      setBodyFatInput('');
      setWaistInput('');
      load();
    } finally {
      setSaving(false);
    }
  };

  const ls = data?.lifeScore;
  const lsRadius = 44;
  const lsCirc = 2 * Math.PI * lsRadius;
  const lsOffset = lsCirc * (1 - (ls?.score || 0) / 100);

  const wtPoints = data?.weightTrend || [];
  const latestWt = wtPoints[wtPoints.length - 1];

  // Build responsive SVG path for weight & trend
  const renderWeightChart = () => {
    if (wtPoints.length === 0) {
      return (
        <div className="py-8 text-center text-xs text-slate-400">
          Log your first weight (or sync from Apple Health) to see your 7-day rolling trend line.
        </div>
      );
    }
    const vals = wtPoints.flatMap((p) => [p.weight_kg, p.trend_kg]);
    const min = Math.min(...vals) - 0.8;
    const max = Math.max(...vals) + 0.8;
    const span = Math.max(1, max - min);
    const W = 320;
    const H = 120;
    const padX = 12;
    const padY = 14;

    const getX = (i: number) =>
      wtPoints.length === 1
        ? W / 2
        : padX + (i / (wtPoints.length - 1)) * (W - padX * 2);
    const getY = (v: number) => H - padY - ((v - min) / span) * (H - padY * 2);

    const trendPath = wtPoints
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.trend_kg).toFixed(1)}`)
      .join(' ');

    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-36 overflow-visible">
        <path
          d={trendPath}
          fill="none"
          stroke="#16A34A"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {wtPoints.map((p, i) => (
          <circle
            key={p.id}
            cx={getX(i)}
            cy={getY(p.weight_kg)}
            r="3.5"
            className="fill-emerald-200 stroke-emerald-700"
            strokeWidth="1.5"
          />
        ))}
      </svg>
    );
  };

  return (
    <div className="space-y-4 pb-28">
      <div className="flex items-center justify-between pt-1">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Award className="w-5 h-5 text-emerald-600" />
          Life Score & Progress
        </h1>
        <button
          type="button"
          onClick={() => setShowLogWeight(true)}
          className="px-3.5 py-2 rounded-2xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" /> Weigh-In
        </button>
      </div>

      {/* Life Score Card */}
      {ls && (
        <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-emerald-100 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-4">
            <div className="relative w-26 h-26 shrink-0 flex items-center justify-center">
              <svg className="w-26 h-26 -rotate-90" viewBox="0 0 104 104">
                <circle
                  cx="52"
                  cy="52"
                  r={lsRadius}
                  strokeWidth="9"
                  fill="none"
                  className="stroke-emerald-100 dark:stroke-slate-800"
                />
                <circle
                  cx="52"
                  cy="52"
                  r={lsRadius}
                  strokeWidth="9"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={lsCirc}
                  strokeDashoffset={lsOffset}
                  className="stroke-emerald-600 transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-extrabold text-slate-900 dark:text-white">
                  {ls.score}
                </span>
                <span className="text-[10px] font-semibold text-slate-400">/ 100</span>
              </div>
            </div>

            <div className="flex-1">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-600">
                Weekly Life Score
              </div>
              <div className="text-lg font-bold text-slate-900 dark:text-white">{ls.tier}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 font-semibold text-orange-500">
                  <Flame className="w-3.5 h-3.5" /> {ls.streak}-day streak
                </span>
                <span>· {ls.daysLogged}/7 days logged</span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            {ls.pillars.map((p) => {
              const pct = Math.round((p.score / p.maxScore) * 100);
              return (
                <div key={p.key}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {p.label}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {p.score}/{p.maxScore} · <span className="text-[11px]">{p.detail}</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {ls.weeklyTips.length > 0 && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
              {ls.weeklyTips.map((t, i) => (
                <div key={i}>• {t}</div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Group Cheers (Opt-in) */}
      {data && data.groupCheers.length > 1 && (
        <section className="bg-white dark:bg-slate-900 rounded-3xl p-4 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-600" /> Group Habit Check-In
            </h2>
            <span className="text-[10px] text-slate-400">Weights & calories stay private</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {data.groupCheers.map((m) => (
              <div
                key={m.id}
                className={`p-3 rounded-2xl border ${
                  m.isMe
                    ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 dark:border-emerald-800'
                    : 'border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-900 dark:text-white">
                    {m.name} {m.isMe ? '(You)' : ''}
                  </span>
                  <span className="text-xs font-extrabold text-emerald-600">{m.score}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  🔥 {m.streak}d streak · {m.tier}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Weight & Rolling Trend */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200/70 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Scale className="w-4 h-4 text-emerald-600" /> Weight & 7-Day Trend
            </h2>
            {latestWt && (
              <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                <span>
                  Latest: <strong>{formatWeight(latestWt.weight_kg, user.unit_system)}</strong>
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-600 font-semibold">
                  <TrendingDown className="w-3.5 h-3.5" /> Trend:{' '}
                  {formatWeight(latestWt.trend_kg, user.unit_system)}
                </span>
              </div>
            )}
          </div>
          {latestWt && (
            <span className="text-[11px] text-slate-400">
              {user.unit_system === 'imperial'
                ? `${kgToLbs(latestWt.trend_kg)} lb`
                : `${latestWt.trend_kg} kg`}
            </span>
          )}
        </div>

        {renderWeightChart()}
      </section>

      {/* Apple Watch Weekly Activity */}
      <section className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200/70 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Activity className="w-4 h-4 text-emerald-600" /> Apple Watch Recent Days
        </h2>
        {!data || data.watchHistory.length === 0 ? (
          <p className="text-xs text-slate-400">
            No Apple Health syncs yet. Open Profile → Apple Health & Watch Sync to connect your iPhone.
          </p>
        ) : (
          <div className="space-y-2">
            {data.watchHistory.slice(-7).map((w) => (
              <div
                key={w.log_date}
                className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
              >
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {w.log_date}
                </span>
                <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300">
                  <span className="flex items-center gap-1">
                    <Footprints className="w-3.5 h-3.5 text-sky-500" />
                    {w.steps.toLocaleString()}
                  </span>
                  <span className="flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-orange-500" />
                    {Math.round(w.active_calories)} kcal
                  </span>
                  <span>{Math.round(w.exercise_minutes)}m</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Weigh-In Modal */}
      {showLogWeight && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center">
          <form
            onSubmit={handleSaveMeasurement}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 dark:text-white">Log Body Measurements</h2>
              <button type="button" onClick={() => setShowLogWeight(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Weight ({user.unit_system === 'imperial' ? 'lb' : 'kg'})
              </label>
              <input
                type="number"
                step="0.1"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder={user.unit_system === 'imperial' ? '168.4' : '76.4'}
                className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Body Fat % (optional)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={bodyFatInput}
                  onChange={(e) => setBodyFatInput(e.target.value)}
                  placeholder="18.5"
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Waist ({user.unit_system === 'imperial' ? 'in' : 'cm'})
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={waistInput}
                  onChange={(e) => setWaistInput(e.target.value)}
                  placeholder={user.unit_system === 'imperial' ? '32.0' : '81'}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-2xl bg-emerald-600 text-white text-sm font-semibold"
            >
              {saving ? 'Saving...' : 'Save Measurement'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
