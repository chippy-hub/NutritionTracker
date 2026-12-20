import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Leaf,
  Loader2,
  Mic,
  MicOff,
  Plus,
  ScanBarcode,
  Search,
  Sparkles,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { compressImageFile } from '../lib/imageUtils';
import { BarcodeScanner } from './BarcodeScanner';
import type { FoodItem, MealType, SavedCombo, User } from '../types';

type LogMode =
  | 'search'
  | 'barcode'
  | 'photo'
  | 'voice'
  | 'label'
  | 'menu'
  | 'quick';

interface ParsedItemDraft {
  name: string;
  brand: string | null;
  serving_label: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  is_plant_based: boolean;
  is_anti_inflammatory: boolean;
}

interface LogSheetProps {
  open: boolean;
  date: string;
  initialMeal: MealType;
  initialMode?: LogMode;
  user: User;
  combos: SavedCombo[];
  onClose: () => void;
  onLogged: () => void;
}

export const LogSheet: React.FC<LogSheetProps> = ({
  open,
  date,
  initialMeal,
  initialMode = 'search',
  user,
  combos,
  onClose,
  onLogged,
}) => {
  const [meal, setMeal] = useState<MealType>(initialMeal);
  const [mode, setMode] = useState<LogMode>(initialMode);
  const [query, setQuery] = useState('');
  const [plantFilter, setPlantFilter] = useState(
    user.diet_profile === 'plant_anti_inflammatory'
  );
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState('1');

  // Barcode
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);

  // AI Voice / Text & Photo
  const [aiText, setAiText] = useState('');
  const [listening, setListening] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiDrafts, setAiDrafts] = useState<ParsedItemDraft[]>([]);
  const [aiNote, setAiNote] = useState('');
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  // Label Scanner
  const [labelHint, setLabelHint] = useState('');
  const [scannedLabel, setScannedLabel] = useState<{
    name: string;
    brand: string | null;
    serving_size: number;
    serving_unit: string;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    fiber: number;
    is_plant_based: boolean;
    is_anti_inflammatory: boolean;
  } | null>(null);

  // Menu Helper
  const [menuText, setMenuText] = useState('');
  const [menuResults, setMenuResults] = useState<{
    summary: string;
    remainingCalories: number;
    remainingProtein: number;
    recommendations: Array<{
      dish: string;
      estimated_calories: number;
      estimated_protein: number;
      estimated_carbs: number;
      estimated_fat: number;
      why_it_fits: string;
      customization_tip: string;
      is_plant_based: boolean;
      is_anti_inflammatory: boolean;
    }>;
  } | null>(null);

  // Quick add / Save combo
  const [quickName, setQuickName] = useState('');
  const [quickCal, setQuickCal] = useState('');
  const [quickProt, setQuickProt] = useState('');
  const [quickCarb, setQuickCarb] = useState('');
  const [quickFat, setQuickFat] = useState('');
  const [quickPlant, setQuickPlant] = useState(
    user.diet_profile === 'plant_anti_inflammatory'
  );
  const [saveAsCombo, setSaveAsCombo] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setMeal(initialMeal);
      setMode(initialMode);
      setError(null);
      setSelectedFood(null);
      setAiDrafts([]);
      setPhotoPreview(null);
      setScannedLabel(null);
      setMenuResults(null);
    }
  }, [open, initialMeal, initialMode]);

  useEffect(() => {
    if (!open || mode !== 'search') return;
    const handle = setTimeout(() => {
      setSearching(true);
      api<{ foods: FoodItem[] }>(
        `/api/foods/search?q=${encodeURIComponent(query)}&plantBased=${plantFilter}`
      )
        .then((res) => setFoods(res.foods))
        .catch(() => undefined)
        .finally(() => setSearching(false));
    }, 220);
    return () => clearTimeout(handle);
  }, [open, mode, query, plantFilter]);

  if (!open) return null;

  const logFoodItem = async (food: FoodItem) => {
    const mult = Math.max(0.1, Number(servings) || 1);
    setSubmitting(true);
    setError(null);
    try {
      await api('/api/diary/log', {
        method: 'POST',
        body: JSON.stringify({
          date,
          items: [
            {
              meal_type: meal,
              food_id: food.id.startsWith('off:') || food.id.startsWith('usda:') ? null : food.id,
              name: food.name,
              brand: food.brand,
              servings: mult,
              serving_label: `${mult} × ${food.serving_unit}`,
              calories: Math.round(food.calories * mult),
              protein: Math.round(food.protein * mult * 10) / 10,
              carbs: Math.round(food.carbs * mult * 10) / 10,
              fat: Math.round(food.fat * mult * 10) / 10,
              fiber: Math.round(food.fiber * mult * 10) / 10,
              is_plant_based: food.is_plant_based,
              is_anti_inflammatory: food.is_anti_inflammatory,
              source: food.source,
            },
          ],
        }),
      });
      onLogged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log food');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBarcodeLookup = async (code: string) => {
    const cleaned = code.trim();
    if (!cleaned) return;
    setBarcodeInput(cleaned);
    setBarcodeLoading(true);
    setError(null);
    try {
      const res = await api<{ food: FoodItem }>(`/api/foods/barcode/${encodeURIComponent(cleaned)}`);
      setSelectedFood(res.food);
      setServings('1');
      setMode('search');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Barcode not found');
    } finally {
      setBarcodeLoading(false);
    }
  };

  const startVoiceDictation = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError('Voice dictation is unavailable in this browser—type your meal below instead!');
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setListening(true);
    setError(null);

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      setAiText((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  const handleParseMealText = async () => {
    if (!aiText.trim()) return;
    setAiLoading(true);
    setError(null);
    try {
      const res = await api<{ items: ParsedItemDraft[]; note: string }>('/api/ai/parse-meal', {
        method: 'POST',
        body: JSON.stringify({ text: aiText }),
      });
      setAiDrafts(res.items);
      setAiNote(res.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI parsing failed');
    } finally {
      setAiLoading(false);
    }
  };

  const handlePhotoSelect = async (
    file: File | undefined,
    target: 'plate' | 'label' | 'menu'
  ) => {
    if (!file) return;
    setError(null);
    setAiLoading(true);
    try {
      const dataUrl = await compressImageFile(file, 1024, 0.82);
      setPhotoPreview(dataUrl);

      if (target === 'plate') {
        const res = await api<{ items: ParsedItemDraft[]; note: string }>('/api/ai/analyze-photo', {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: dataUrl, caption: aiText }),
        });
        setAiDrafts(res.items);
        setAiNote(res.note);
      } else if (target === 'label') {
        const res = await api<{ label: NonNullable<typeof scannedLabel> }>('/api/ai/scan-label', {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: dataUrl, hintName: labelHint }),
        });
        setScannedLabel(res.label);
      } else if (target === 'menu') {
        const res = await api<NonNullable<typeof menuResults>>('/api/ai/analyze-menu', {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: dataUrl, menuText, date }),
        });
        setMenuResults(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze image');
    } finally {
      setAiLoading(false);
    }
  };

  const logAIDrafts = async () => {
    if (aiDrafts.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      await api('/api/diary/log', {
        method: 'POST',
        body: JSON.stringify({
          date,
          photoDataUrl: mode === 'photo' ? photoPreview || undefined : undefined,
          items: aiDrafts.map((d) => ({
            meal_type: meal,
            name: d.name,
            brand: d.brand,
            servings: 1,
            serving_label: d.serving_label || '1 serving',
            calories: Number(d.calories) || 0,
            protein: Number(d.protein) || 0,
            carbs: Number(d.carbs) || 0,
            fat: Number(d.fat) || 0,
            fiber: Number(d.fiber) || 0,
            is_plant_based: d.is_plant_based,
            is_anti_inflammatory: d.is_anti_inflammatory,
            source: mode === 'photo' ? 'ai_photo' : 'ai_text',
          })),
        }),
      });
      onLogged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save items');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAndLogLabel = async () => {
    if (!scannedLabel) return;
    setSubmitting(true);
    setError(null);
    try {
      const saved = await api<{ food: FoodItem }>('/api/foods', {
        method: 'POST',
        body: JSON.stringify({
          ...scannedLabel,
          barcode: barcodeInput || null,
          source: 'label_scan',
        }),
      });
      await api('/api/diary/log', {
        method: 'POST',
        body: JSON.stringify({
          date,
          items: [
            {
              meal_type: meal,
              food_id: saved.food.id,
              name: scannedLabel.name,
              brand: scannedLabel.brand,
              servings: 1,
              serving_label: `${scannedLabel.serving_size} ${scannedLabel.serving_unit}`,
              calories: scannedLabel.calories,
              protein: scannedLabel.protein,
              carbs: scannedLabel.carbs,
              fat: scannedLabel.fat,
              fiber: scannedLabel.fiber,
              is_plant_based: scannedLabel.is_plant_based,
              is_anti_inflammatory: scannedLabel.is_anti_inflammatory,
              source: 'label_scan',
            },
          ],
        }),
      });
      onLogged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save label');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim() || !quickCal) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: quickName.trim(),
        calories: Number(quickCal) || 0,
        protein: Number(quickProt) || 0,
        carbs: Number(quickCarb) || 0,
        fat: Number(quickFat) || 0,
        fiber: 0,
        is_plant_based: quickPlant,
        is_anti_inflammatory: false,
      };
      if (saveAsCombo) {
        await api('/api/foods/combos', {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            icon: quickPlant ? '🌱' : '⚡',
            meal_type: meal,
            is_pinned: true,
          }),
        });
      }
      await api('/api/diary/log', {
        method: 'POST',
        body: JSON.stringify({
          date,
          items: [
            {
              ...payload,
              meal_type: meal,
              servings: 1,
              serving_label: '1 quick entry',
              source: 'quick',
            },
          ],
        }),
      });
      onLogged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to quick-add');
    } finally {
      setSubmitting(false);
    }
  };

  const handleComboTap = async (combo: SavedCombo) => {
    setSubmitting(true);
    try {
      await api(`/api/foods/combos/${combo.id}/log`, {
        method: 'POST',
        body: JSON.stringify({ date, meal_type: meal, servings: 1 }),
      });
      onLogged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log combo');
    } finally {
      setSubmitting(false);
    }
  };

  const modes: Array<{ id: LogMode; label: string; icon: React.ReactNode }> = [
    { id: 'search', label: 'Search', icon: <Search className="w-3.5 h-3.5" /> },
    { id: 'barcode', label: 'Barcode', icon: <ScanBarcode className="w-3.5 h-3.5" /> },
    { id: 'photo', label: 'AI Photo', icon: <Camera className="w-3.5 h-3.5" /> },
    { id: 'voice', label: 'Voice/AI', icon: <Mic className="w-3.5 h-3.5" /> },
    { id: 'label', label: 'Label', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'menu', label: 'Menu', icon: <UtensilsCrossed className="w-3.5 h-3.5" /> },
    { id: 'quick', label: 'Quick', icon: <Zap className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 safe-bottom">
        {/* Top bar */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900 dark:text-white">Log Food</span>
            <select
              value={meal}
              onChange={(e) => setMeal(e.target.value as MealType)}
              className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border-0 focus:outline-none"
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snack">Snack</option>
            </select>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode tabs */}
        <div className="px-4 py-2.5 flex gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-100 dark:border-slate-800">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                setError(null);
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                mode === m.id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {m.icon}
              {m.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {error && (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* SEARCH MODE */}
          {mode === 'search' && !selectedFood && (
            <>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search Huel, blueberries, tofu, brands..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPlantFilter((p) => !p)}
                  title="Plant-based filter"
                  className={`px-3 rounded-2xl text-xs font-semibold flex items-center gap-1 border transition ${
                    plantFilter
                      ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <Leaf className="w-3.5 h-3.5" />
                  Plant
                </button>
              </div>

              {combos.length > 0 && !query && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    1-Tap Saved Combos
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {combos.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleComboTap(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-900 dark:text-emerald-200"
                      >
                        <span>{c.icon}</span>
                        <span>{c.name}</span>
                        <span className="text-emerald-600 dark:text-emerald-400">{c.calories}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                {searching && (
                  <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> Searching local, Open Food Facts & USDA...
                  </div>
                )}
                {foods.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setSelectedFood(f);
                      setServings('1');
                    }}
                    className="w-full text-left p-3 rounded-2xl border border-slate-100 dark:border-slate-800 hover:border-emerald-400 bg-slate-50/70 dark:bg-slate-800/50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                        {f.name}
                        {f.is_plant_based && (
                          <Leaf className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        )}
                        {f.is_anti_inflammatory && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 shrink-0">
                            Anti-Inflam
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {f.brand ? `${f.brand} · ` : ''}
                        {f.serving_unit} · P {f.protein}g · C {f.carbs}g · F {f.fat}g
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-bold text-sm text-slate-900 dark:text-white">
                        {f.calories}
                      </div>
                      <div className="text-[10px] text-slate-400">kcal</div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}

          {/* SELECTED FOOD SERVINGS CONFIRMATION */}
          {mode === 'search' && selectedFood && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setSelectedFood(null)}
                className="text-xs font-semibold text-emerald-600"
              >
                ← Back to results
              </button>
              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900">
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  {selectedFood.name}
                  {selectedFood.is_plant_based && <Leaf className="w-4 h-4 text-emerald-600" />}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedFood.brand ? `${selectedFood.brand} · ` : ''}1 serving ={' '}
                  {selectedFood.serving_unit}
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Servings
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    value={servings}
                    onChange={(e) => setServings(e.target.value)}
                    className="w-24 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold dark:text-white"
                  />
                  {[0.5, 1, 1.5, 2].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setServings(String(n))}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        Number(servings) === n
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {n}×
                    </button>
                  ))}
                </div>

                <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                  {[
                    ['Calories', Math.round(selectedFood.calories * (Number(servings) || 1)), ''],
                    ['Protein', Math.round(selectedFood.protein * (Number(servings) || 1)), 'g'],
                    ['Carbs', Math.round(selectedFood.carbs * (Number(servings) || 1)), 'g'],
                    ['Fat', Math.round(selectedFood.fat * (Number(servings) || 1)), 'g'],
                  ].map(([lbl, val, unit]) => (
                    <div
                      key={String(lbl)}
                      className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800"
                    >
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {val}
                        {unit}
                      </div>
                      <div className="text-[10px] text-slate-500">{lbl}</div>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => logFoodItem(selectedFood)}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                {submitting ? 'Logging...' : `Add to ${meal}`}
              </button>
            </div>
          )}

          {/* BARCODE MODE */}
          {mode === 'barcode' && (
            <div className="space-y-3">
              <BarcodeScanner onDetected={handleBarcodeLookup} />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Or enter UPC / EAN barcode..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                />
                <button
                  type="button"
                  disabled={barcodeLoading}
                  onClick={() => handleBarcodeLookup(barcodeInput)}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                >
                  {barcodeLoading ? '...' : 'Lookup'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setMode('label')}
                className="w-full py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
              >
                Missing barcode? Snap the Nutrition Facts Label instead →
              </button>
            </div>
          )}

          {/* AI VOICE / TEXT MODE */}
          {mode === 'voice' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Speak or type naturally — e.g. <em>&ldquo;2 scoops Huel Black vanilla with oat milk and a cup of blueberries&rdquo;</em>
              </p>
              <textarea
                rows={3}
                value={aiText}
                onChange={(e) => setAiText(e.target.value)}
                placeholder="Describe your meal..."
                className="w-full p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={startVoiceDictation}
                  className={`px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                    listening
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {listening ? 'Listening...' : 'Speak'}
                </button>
                <button
                  type="button"
                  disabled={aiLoading || !aiText.trim()}
                  onClick={handleParseMealText}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Analyze Meal
                </button>
              </div>
            </div>
          )}

          {/* AI PHOTO MODE */}
          {mode === 'photo' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Snap a plate or bowl photo. Add an optional note (e.g. &ldquo;dressed with olive oil&rdquo;) for even sharper estimates.
              </p>
              <input
                type="text"
                value={aiText}
                onChange={(e) => setAiText(e.target.value)}
                placeholder="Optional note (e.g. plant-based, 1 tbsp tahini)..."
                className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
              />
              <label className="block w-full py-6 rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 text-center cursor-pointer">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handlePhotoSelect(e.target.files?.[0], 'plate')}
                />
                {aiLoading ? (
                  <div className="flex flex-col items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    Analyzing meal photo with AI...
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                    <Camera className="w-6 h-6" />
                    Tap to Take or Upload Meal Photo
                  </div>
                )}
              </label>
              {photoPreview && (
                <img
                  src={photoPreview}
                  alt="Meal preview"
                  className="w-full max-h-44 object-cover rounded-2xl"
                />
              )}
            </div>
          )}

          {/* SHARED AI DRAFTS EDITOR (for Voice & Photo) */}
          {(mode === 'voice' || mode === 'photo') && aiDrafts.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              {aiNote && (
                <div className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-2.5 rounded-xl">
                  {aiNote}
                </div>
              )}
              {aiDrafts.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={item.name}
                      onChange={(e) =>
                        setAiDrafts((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                        )
                      }
                      className="font-semibold text-sm bg-transparent text-slate-900 dark:text-white flex-1 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAiDrafts((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-xs">
                    {(
                      [
                        ['kcal', 'calories'],
                        ['P (g)', 'protein'],
                        ['C (g)', 'carbs'],
                        ['F (g)', 'fat'],
                      ] as const
                    ).map(([lbl, key]) => (
                      <label key={key} className="block">
                        <span className="text-[10px] text-slate-400">{lbl}</span>
                        <input
                          type="number"
                          value={item[key]}
                          onChange={(e) =>
                            setAiDrafts((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, [key]: Number(e.target.value) } : x
                              )
                            )
                          }
                          className="w-full px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold dark:text-white"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button
                type="button"
                disabled={submitting}
                onClick={logAIDrafts}
                className="w-full py-3 rounded-2xl bg-emerald-600 text-white font-semibold text-sm flex items-center justify-center gap-2"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Saving...' : `Log ${aiDrafts.length} Item(s) to ${meal}`}
              </button>
            </div>
          )}

          {/* LABEL SCANNER MODE */}
          {mode === 'label' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Snap a package&apos;s Nutrition Facts panel — Cal-Track saves it to your shared food database and logs it.
              </p>
              <input
                type="text"
                value={labelHint}
                onChange={(e) => setLabelHint(e.target.value)}
                placeholder="Product name hint (optional)"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
              />
              <label className="block w-full py-5 rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 text-center cursor-pointer">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handlePhotoSelect(e.target.files?.[0], 'label')}
                />
                {aiLoading ? (
                  <div className="flex flex-col items-center gap-2 text-emerald-700 text-xs font-semibold">
                    <Loader2 className="w-6 h-6 animate-spin" /> Reading Nutrition Facts...
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                    <Camera className="w-6 h-6" /> Snap Nutrition Facts Label
                  </div>
                )}
              </label>

              {scannedLabel && (
                <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-3">
                  <input
                    value={scannedLabel.name}
                    onChange={(e) =>
                      setScannedLabel({ ...scannedLabel, name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 text-sm font-bold dark:text-white"
                  />
                  <div className="grid grid-cols-4 gap-2 text-xs">
                    {(
                      [
                        ['kcal', 'calories'],
                        ['Protein', 'protein'],
                        ['Carbs', 'carbs'],
                        ['Fat', 'fat'],
                      ] as const
                    ).map(([lbl, key]) => (
                      <label key={key}>
                        <span className="text-[10px] text-slate-500">{lbl}</span>
                        <input
                          type="number"
                          value={scannedLabel[key]}
                          onChange={(e) =>
                            setScannedLabel({
                              ...scannedLabel,
                              [key]: Number(e.target.value),
                            })
                          }
                          className="w-full px-2 py-1 rounded-lg bg-white dark:bg-slate-800 text-xs font-bold dark:text-white"
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSaveAndLogLabel}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                  >
                    {submitting ? 'Saving...' : 'Save Food & Log'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* RESTAURANT MENU HELPER */}
          {mode === 'menu' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Snap a restaurant menu or paste menu items. AI recommends dishes matching your remaining budget and diet profile!
              </p>
              <textarea
                rows={3}
                value={menuText}
                onChange={(e) => setMenuText(e.target.value)}
                placeholder="Paste menu items here (optional if uploading a menu photo)..."
                className="w-full p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
              />
              <div className="flex gap-2">
                <label className="flex-1 py-2.5 px-3 rounded-xl border border-emerald-300 dark:border-emerald-800 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handlePhotoSelect(e.target.files?.[0], 'menu')}
                  />
                  📷 Snap Menu
                </label>
                <button
                  type="button"
                  disabled={aiLoading || !menuText.trim()}
                  onClick={async () => {
                    setAiLoading(true);
                    setError(null);
                    try {
                      const res = await api<NonNullable<typeof menuResults>>(
                        '/api/ai/analyze-menu',
                        {
                          method: 'POST',
                          body: JSON.stringify({ menuText, date }),
                        }
                      );
                      setMenuResults(res);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Menu analysis failed');
                    } finally {
                      setAiLoading(false);
                    }
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {aiLoading ? 'Checking...' : 'Analyze Text'}
                </button>
              </div>

              {menuResults && (
                <div className="space-y-2.5 pt-2">
                  <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-2xl">
                    Budget left: <strong>{menuResults.remainingCalories} kcal</strong> ·{' '}
                    <strong>{menuResults.remainingProtein}g protein</strong>
                    <div className="mt-1">{menuResults.summary}</div>
                  </div>
                  {menuResults.recommendations.map((rec, i) => (
                    <div
                      key={i}
                      className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1">
                          {rec.dish}
                          {rec.is_plant_based && <Leaf className="w-3.5 h-3.5 text-emerald-600" />}
                        </div>
                        <span className="text-xs font-bold text-emerald-600 shrink-0">
                          {rec.estimated_calories} kcal
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        P {rec.estimated_protein}g · C {rec.estimated_carbs}g · F {rec.estimated_fat}g
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300">{rec.why_it_fits}</p>
                      {rec.customization_tip && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          Tip: {rec.customization_tip}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await api('/api/diary/log', {
                            method: 'POST',
                            body: JSON.stringify({
                              date,
                              items: [
                                {
                                  meal_type: meal,
                                  name: rec.dish,
                                  servings: 1,
                                  serving_label: '1 restaurant order',
                                  calories: rec.estimated_calories,
                                  protein: rec.estimated_protein,
                                  carbs: rec.estimated_carbs,
                                  fat: rec.estimated_fat,
                                  fiber: 4,
                                  is_plant_based: rec.is_plant_based,
                                  is_anti_inflammatory: rec.is_anti_inflammatory,
                                  source: 'menu_ai',
                                },
                              ],
                            }),
                          });
                          onLogged();
                          onClose();
                        }}
                        className="mt-1 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                      >
                        Log This Dish
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* QUICK ADD / SAVE COMBO */}
          {mode === 'quick' && (
            <form onSubmit={handleQuickAdd} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Item or Combo Name
                </label>
                <input
                  type="text"
                  required
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="e.g. Huel Black + Banana"
                  className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Calories
                  </label>
                  <input
                    type="number"
                    required
                    value={quickCal}
                    onChange={(e) => setQuickCal(e.target.value)}
                    placeholder="400"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Protein (g)
                  </label>
                  <input
                    type="number"
                    value={quickProt}
                    onChange={(e) => setQuickProt(e.target.value)}
                    placeholder="40"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Carbs (g)
                  </label>
                  <input
                    type="number"
                    value={quickCarb}
                    onChange={(e) => setQuickCarb(e.target.value)}
                    placeholder="17"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Fat (g)
                  </label>
                  <input
                    type="number"
                    value={quickFat}
                    onChange={(e) => setQuickFat(e.target.value)}
                    placeholder="18"
                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={quickPlant}
                  onChange={(e) => setQuickPlant(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                100% Plant-Based
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={saveAsCombo}
                  onChange={(e) => setSaveAsCombo(e.target.checked)}
                  className="w-4 h-4 accent-emerald-600"
                />
                Pin as a 1-tap Saved Combo on my Today screen
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-emerald-600 text-white font-semibold text-sm"
              >
                {submitting ? 'Logging...' : `Quick Add to ${meal}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
