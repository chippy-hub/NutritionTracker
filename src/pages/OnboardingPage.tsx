import React, { useState } from 'react';
import { ArrowRight, Check, Leaf, Sparkles } from 'lucide-react';
import { Logo } from '../components/Logo';
import { api } from '../lib/api';
import { lbsToKg } from '../lib/units';
import type { DietProfile, GoalType, User } from '../types';

interface OnboardingPageProps {
  user: User;
  onComplete: (user: User) => void;
}

const DIET_CARDS: Array<{
  id: DietProfile;
  title: string;
  desc: string;
  badge?: string;
}> = [
  {
    id: 'plant_anti_inflammatory',
    title: 'Plant-Based & Anti-Inflammatory',
    desc: '100% plant-powered focus on fiber, polyphenols, omega-3 seeds, greens & berries.',
    badge: '🌱 Leaf Focus',
  },
  {
    id: 'high_protein',
    title: 'High-Protein',
    desc: 'Great for Huel Black shakes, muscle maintenance, and steady satiety.',
  },
  {
    id: 'balanced',
    title: 'Balanced Everyday',
    desc: 'Flexible 25/45/30 macro split for steady weight & energy.',
  },
  {
    id: 'mediterranean',
    title: 'Mediterranean',
    desc: 'Olive oil, legumes, whole grains, colorful produce & heart-healthy fats.',
  },
  {
    id: 'keto',
    title: 'Low-Carb / Keto',
    desc: 'Low net carbs with higher healthy fats and moderate protein.',
  },
];

const QUICK_STARTERS = [
  {
    id: 'huel-vanilla',
    name: 'Huel Black — Vanilla (2 scoops)',
    icon: '🥤',
    meal_type: 'breakfast' as const,
    calories: 400,
    protein: 40,
    carbs: 17,
    fat: 18,
    fiber: 6,
    is_plant_based: true,
    is_anti_inflammatory: false,
  },
  {
    id: 'huel-choc',
    name: 'Huel Black — Chocolate (2 scoops)',
    icon: '🍫',
    meal_type: 'lunch' as const,
    calories: 400,
    protein: 40,
    carbs: 17,
    fat: 18,
    fiber: 7,
    is_plant_based: true,
    is_anti_inflammatory: false,
  },
  {
    id: 'berry-smoothie',
    name: 'Blueberry Chia & Spinach Smoothie',
    icon: '🫐',
    meal_type: 'breakfast' as const,
    calories: 345,
    protein: 14,
    carbs: 38,
    fat: 16,
    fiber: 14,
    is_plant_based: true,
    is_anti_inflammatory: true,
  },
  {
    id: 'turmeric-shot',
    name: 'Turmeric & Ginger Shot',
    icon: '🧡',
    meal_type: 'breakfast' as const,
    calories: 25,
    protein: 0.5,
    carbs: 5,
    fat: 0,
    fiber: 0.5,
    is_plant_based: true,
    is_anti_inflammatory: true,
  },
  {
    id: 'matcha-latte',
    name: 'Unsweetened Matcha Oat Latte',
    icon: '🍵',
    meal_type: 'breakfast' as const,
    calories: 120,
    protein: 3,
    carbs: 16,
    fat: 5,
    fiber: 2,
    is_plant_based: true,
    is_anti_inflammatory: true,
  },
];

export const OnboardingPage: React.FC<OnboardingPageProps> = ({ user, onComplete }) => {
  const [step, setStep] = useState(1);
  const [unitSystem, setUnitSystem] = useState<'imperial' | 'metric'>(user.unit_system || 'imperial');
  const [goalType, setGoalType] = useState<GoalType>(user.goal_type || 'maintain');
  const [dietProfile, setDietProfile] = useState<DietProfile>(user.diet_profile || 'balanced');
  const [sex, setSex] = useState<'male' | 'female' | 'other'>(user.sex || 'male');
  const [age, setAge] = useState(35);
  const [weightInput, setWeightInput] = useState(unitSystem === 'imperial' ? '170' : '77');
  const [heightFeet, setHeightFeet] = useState('5');
  const [heightInches, setHeightInches] = useState('9');
  const [heightCmInput, setHeightCmInput] = useState('175');
  const [activityLevel, setActivityLevel] = useState('moderate');
  const [fastingEnabled, setFastingEnabled] = useState(false);
  const [selectedStarters, setSelectedStarters] = useState<string[]>(['huel-vanilla']);
  const [saving, setSaving] = useState(false);

  const toggleStarter = (id: string) => {
    setSelectedStarters((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      const weightKg =
        unitSystem === 'imperial'
          ? lbsToKg(Number(weightInput) || 170)
          : Number(weightInput) || 77;
      const heightCm =
        unitSystem === 'imperial'
          ? ((Number(heightFeet) || 5) * 12 + (Number(heightInches) || 8)) * 2.54
          : Number(heightCmInput) || 175;

      const targets = await api<{
        calorie_target: number;
        protein_target: number;
        carbs_target: number;
        fat_target: number;
        fiber_target: number;
        water_target_ml: number;
        fruit_target: number;
        veg_target: number;
      }>('/api/profile/calculate-targets', {
        method: 'POST',
        body: JSON.stringify({
          weight_kg: Math.max(35, weightKg),
          height_cm: Math.max(120, heightCm),
          age: Math.max(18, Math.min(95, age)),
          sex,
          activity_level: activityLevel,
          goal_type: goalType,
          diet_profile: dietProfile,
        }),
      });

      const res = await api<{ user: User }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          onboarded: true,
          unit_system: unitSystem,
          goal_type: goalType,
          diet_profile: dietProfile,
          activity_level: activityLevel,
          sex,
          height_cm: Math.round(heightCm),
          birth_year: new Date().getFullYear() - age,
          fasting_enabled: fastingEnabled,
          ...targets,
        }),
      });

      // Log initial weight & pin selected quick combos
      await api('/api/progress/measurements', {
        method: 'POST',
        body: JSON.stringify({ weight_kg: Math.round(weightKg * 100) / 100 }),
      }).catch(() => undefined);

      for (const starter of QUICK_STARTERS.filter((s) => selectedStarters.includes(s.id))) {
        await api('/api/foods/combos', {
          method: 'POST',
          body: JSON.stringify({
            name: starter.name,
            icon: starter.icon,
            meal_type: starter.meal_type,
            calories: starter.calories,
            protein: starter.protein,
            carbs: starter.carbs,
            fat: starter.fat,
            fiber: starter.fiber,
            is_plant_based: starter.is_plant_based,
            is_anti_inflammatory: starter.is_anti_inflammatory,
            is_pinned: true,
          }),
        }).catch(() => undefined);
      }

      onComplete(res.user);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6FAF7] dark:bg-slate-950 p-5 flex flex-col items-center justify-center safe-top safe-bottom">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-xl border border-emerald-100 dark:border-slate-800 p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <Logo size={34} subtitle={`Welcome, ${user.name}`} />
          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
            Step {step} of 3
          </span>
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Set your daily target
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                We&apos;ll calculate a smart starting calorie and macro budget—editable anytime.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['lose', 'maintain', 'gain'] as GoalType[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGoalType(g)}
                  className={`py-2.5 px-3 rounded-2xl text-xs font-semibold border transition ${
                    goalType === g
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {g === 'lose' ? 'Lose Weight' : g === 'maintain' ? 'Maintain' : 'Build Muscle'}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              {(['imperial', 'metric'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => {
                    setUnitSystem(u);
                    setWeightInput(u === 'imperial' ? '170' : '77');
                  }}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${
                    unitSystem === u
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {u === 'imperial' ? 'US (lbs / oz)' : 'Metric (kg / ml)'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Current Weight ({unitSystem === 'imperial' ? 'lb' : 'kg'})
                </label>
                <input
                  type="number"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm dark:text-white"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Age
                </label>
                <input
                  type="number"
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {unitSystem === 'imperial' ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Height (ft)
                    </label>
                    <input
                      type="number"
                      value={heightFeet}
                      onChange={(e) => setHeightFeet(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      (in)
                    </label>
                    <input
                      type="number"
                      value={heightInches}
                      onChange={(e) => setHeightInches(e.target.value)}
                      className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm dark:text-white"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Height (cm)
                  </label>
                  <input
                    type="number"
                    value={heightCmInput}
                    onChange={(e) => setHeightCmInput(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm dark:text-white"
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Sex (for BMR)
                </label>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as 'male' | 'female' | 'other')}
                  className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm dark:text-white"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Neutral</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Typical Activity Level
              </label>
              <select
                value={activityLevel}
                onChange={(e) => setActivityLevel(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm dark:text-white"
              >
                <option value="sedentary">Sedentary (desk job, light walking)</option>
                <option value="light">Lightly Active (1–3 workouts/wk)</option>
                <option value="moderate">Moderately Active (3–5 workouts/wk)</option>
                <option value="active">Very Active (6–7 workouts/wk)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20"
            >
              Choose Eating Style <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                How do you prefer to eat?
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                AI food logging and menu recommendations automatically respect your style.
              </p>
            </div>

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {DIET_CARDS.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setDietProfile(card.id)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition ${
                    dietProfile === card.id
                      ? 'border-emerald-600 bg-emerald-50/90 dark:bg-emerald-950/50'
                      : 'border-slate-200 dark:border-slate-800 hover:border-emerald-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                      {card.id === 'plant_anti_inflammatory' && (
                        <Leaf className="w-4 h-4 text-emerald-600" />
                      )}
                      {card.title}
                    </span>
                    {card.badge && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300">
                        {card.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{card.desc}</p>
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Enable Intermittent Fasting Timer
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Shows a clean 16:8 fasting countdown on your Today screen
                </div>
              </div>
              <input
                type="checkbox"
                checked={fastingEnabled}
                onChange={(e) => setFastingEnabled(e.target.checked)}
                className="w-5 h-5 accent-emerald-600"
              />
            </label>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                Quick-Log Favorites <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Pin 1-Tap Staples <Sparkles className="w-5 h-5 text-emerald-600" />
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Tap any daily go-tos (like Huel shakes or smoothies) to pin them to your home screen.
              </p>
            </div>

            <div className="space-y-2">
              {QUICK_STARTERS.map((s) => {
                const active = selectedStarters.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleStarter(s.id)}
                    className={`w-full flex items-center justify-between p-3 rounded-2xl border text-left transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{s.icon}</span>
                      <div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {s.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {s.calories} kcal · {s.protein}g protein · {s.fiber}g fiber
                        </div>
                      </div>
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300"
              >
                Back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-lg shadow-emerald-600/20 disabled:opacity-60"
              >
                {saving ? 'Setting up Cal-Track...' : 'Start Tracking'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
