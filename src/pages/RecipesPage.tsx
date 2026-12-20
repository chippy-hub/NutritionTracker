import React, { useEffect, useState } from 'react';
import {
  Check,
  ChefHat,
  Leaf,
  Loader2,
  Plus,
  Search,
  ShoppingCart,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { GroceryItem, MealType, Recipe, User } from '../types';

interface RecipesPageProps {
  user: User;
  date: string;
  onLoggedRecipe: () => void;
}

export const RecipesPage: React.FC<RecipesPageProps> = ({ user, date, onLoggedRecipe }) => {
  const [tab, setTab] = useState<'recipes' | 'grocery'>('recipes');
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [search, setSearch] = useState('');
  const [plantOnly, setPlantOnly] = useState(
    user.diet_profile === 'plant_anti_inflammatory'
  );
  const [antiOnly, setAntiOnly] = useState(false);
  const [selected, setSelected] = useState<Recipe | null>(null);
  const [logMeal, setLogMeal] = useState<MealType>('dinner');
  const [logServings, setLogServings] = useState('1');
  const [toast, setToast] = useState<string | null>(null);

  // Import / New recipe modal
  const [showImport, setShowImport] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importErr, setImportErr] = useState<string | null>(null);

  // Manual new recipe modal
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newServings, setNewServings] = useState('4');
  const [newCal, setNewCal] = useState('350');
  const [newProt, setNewProt] = useState('18');
  const [newCarb, setNewCarb] = useState('45');
  const [newFat, setNewFat] = useState('10');
  const [newFiber, setNewFiber] = useState('10');
  const [newPlant, setNewPlant] = useState(true);
  const [newAnti, setNewAnti] = useState(true);
  const [newIngs, setNewIngs] = useState('');
  const [newSteps, setNewSteps] = useState('');

  // Grocery
  const [grocery, setGrocery] = useState<GroceryItem[]>([]);
  const [gName, setGName] = useState('');
  const [gQty, setGQty] = useState('');
  const [gCat, setGCat] = useState('Produce');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  const loadRecipes = () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (plantOnly) params.set('plantBased', 'true');
    if (antiOnly) params.set('antiInflammatory', 'true');
    api<{ recipes: Recipe[] }>(`/api/recipes?${params.toString()}`)
      .then((res) => setRecipes(res.recipes))
      .catch(() => undefined);
  };

  const loadGrocery = () => {
    api<{ items: GroceryItem[] }>('/api/grocery')
      .then((res) => setGrocery(res.items))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadRecipes();
  }, [search, plantOnly, antiOnly]);

  useEffect(() => {
    if (tab === 'grocery') loadGrocery();
  }, [tab]);

  const handleImportRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setImporting(true);
    setImportErr(null);
    try {
      const res = await api<{ recipe: Omit<Recipe, 'id' | 'user_id' | 'author_name' | 'household_id' | 'visibility' | 'source_url'> }>(
        '/api/ai/import-recipe',
        {
          method: 'POST',
          body: JSON.stringify({
            url: importUrl.trim() || undefined,
            text: importText.trim() || undefined,
          }),
        }
      );
      const saved = await api<{ recipe: Recipe }>('/api/recipes', {
        method: 'POST',
        body: JSON.stringify({
          ...res.recipe,
          visibility: user.household_id ? 'household' : 'group',
          source_url: importUrl.trim() || null,
        }),
      });
      setShowImport(false);
      setImportUrl('');
      setImportText('');
      loadRecipes();
      setSelected(saved.recipe);
      notify('Recipe imported & saved!');
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    const ingredients = newIngs
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => ({ name: line, quantity: '', category: 'Produce' }));
    const instructions = newSteps
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const saved = await api<{ recipe: Recipe }>('/api/recipes', {
      method: 'POST',
      body: JSON.stringify({
        title: newTitle,
        description: newDesc,
        servings: Number(newServings) || 4,
        visibility: user.household_id ? 'household' : 'group',
        diet_tags: [
          ...(newPlant ? ['Plant-Based'] : []),
          ...(newAnti ? ['Anti-Inflammatory'] : []),
        ],
        is_plant_based: newPlant,
        is_anti_inflammatory: newAnti,
        calories_per_serving: Number(newCal) || 0,
        protein_per_serving: Number(newProt) || 0,
        carbs_per_serving: Number(newCarb) || 0,
        fat_per_serving: Number(newFat) || 0,
        fiber_per_serving: Number(newFiber) || 0,
        ingredients,
        instructions,
      }),
    });
    setShowCreate(false);
    setNewTitle('');
    setNewDesc('');
    setNewIngs('');
    setNewSteps('');
    loadRecipes();
    setSelected(saved.recipe);
    notify('Recipe created!');
  };

  const handleLogRecipe = async () => {
    if (!selected) return;
    await api(`/api/recipes/${selected.id}/log`, {
      method: 'POST',
      body: JSON.stringify({
        date,
        meal_type: logMeal,
        servings: Number(logServings) || 1,
      }),
    });
    notify(`Logged ${selected.title}`);
    setSelected(null);
    onLoggedRecipe();
  };

  const handleSendToGrocery = async (recipeId: string) => {
    const res = await api<{ added: number }>(`/api/recipes/${recipeId}/to-grocery`, {
      method: 'POST',
    });
    notify(`Added ${res.added} ingredients to Grocery List`);
  };

  const handleAddGrocery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gName.trim()) return;
    await api('/api/grocery', {
      method: 'POST',
      body: JSON.stringify({ name: gName.trim(), quantity: gQty.trim() || null, category: gCat }),
    });
    setGName('');
    setGQty('');
    loadGrocery();
  };

  return (
    <div className="space-y-4 pb-28">
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ChefHat className="w-5 h-5 text-emerald-600" />
          Kitchen & Plans
        </h1>
        <div className="bg-slate-200/70 dark:bg-slate-800 p-1 rounded-2xl flex text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('recipes')}
            className={`px-3 py-1.5 rounded-xl transition ${
              tab === 'recipes'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500'
            }`}
          >
            Recipes
          </button>
          <button
            type="button"
            onClick={() => setTab('grocery')}
            className={`px-3 py-1.5 rounded-xl transition flex items-center gap-1 ${
              tab === 'grocery'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" /> Grocery
          </button>
        </div>
      </div>

      {tab === 'recipes' && (
        <>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search recipes..."
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="px-3.5 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" /> AI Import
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="px-3 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setPlantOnly((p) => !p)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1 ${
                plantOnly
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Leaf className="w-3.5 h-3.5" /> 100% Plant-Based
            </button>
            <button
              type="button"
              onClick={() => setAntiOnly((p) => !p)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                antiOnly
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              ✨ Anti-Inflammatory
            </button>
          </div>

          <div className="space-y-3">
            {recipes.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelected(r)}
                className="w-full text-left bg-white dark:bg-slate-900 rounded-3xl p-4 border border-slate-200/70 dark:border-slate-800 shadow-xs space-y-2 hover:border-emerald-400 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                    {r.title}
                    {r.is_plant_based && <Leaf className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </div>
                  <span className="shrink-0 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 px-2.5 py-1 rounded-full">
                    {r.calories_per_serving} kcal
                  </span>
                </div>
                {r.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {r.description}
                  </p>
                )}
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    P {r.protein_per_serving}g · C {r.carbs_per_serving}g · F {r.fat_per_serving}g ·
                    Fiber {r.fiber_per_serving}g
                  </span>
                  <span>by {r.author_name}</span>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {tab === 'grocery' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {user.household_id
                ? 'Synced live with your Household'
                : 'Personal list (join a Household in Profile to share live with Christy/partner)'}
            </div>
            <form onSubmit={handleAddGrocery} className="flex gap-2">
              <input
                type="text"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                placeholder="Add item (e.g. Baby spinach)..."
                className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
              />
              <input
                type="text"
                value={gQty}
                onChange={(e) => setGQty(e.target.value)}
                placeholder="Qty"
                className="w-20 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
              />
              <select
                value={gCat}
                onChange={(e) => setGCat(e.target.value)}
                className="px-2 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
              >
                <option>Produce</option>
                <option>Pantry</option>
                <option>Refrigerated</option>
                <option>Frozen</option>
                <option>Other</option>
              </select>
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
              >
                Add
              </button>
            </form>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/70 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {grocery.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Your grocery list is empty. Add items above or tap &ldquo;Add to Grocery List&rdquo; on any recipe!
              </div>
            ) : (
              grocery.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/api/grocery/${item.id}`, {
                        method: 'PUT',
                        body: JSON.stringify({ checked: !item.checked }),
                      });
                      loadGrocery();
                    }}
                    className="flex items-center gap-3 flex-1 text-left"
                  >
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                        item.checked
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {Boolean(item.checked) && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <div className={item.checked ? 'line-through opacity-50' : ''}>
                      <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {item.category}
                        {item.quantity ? ` · ${item.quantity}` : ''}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/api/grocery/${item.id}`, { method: 'DELETE' });
                      loadGrocery();
                    }}
                    className="p-1 text-slate-300 hover:text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          {grocery.some((g) => g.checked) && (
            <button
              type="button"
              onClick={async () => {
                await api('/api/grocery/clear-checked', { method: 'DELETE' });
                loadGrocery();
              }}
              className="w-full py-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500"
            >
              Clear Checked Items
            </button>
          )}
        </div>
      )}

      {/* Recipe Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col p-5 overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  {selected.title}
                  {selected.is_plant_based && <Leaf className="w-4 h-4 text-emerald-600" />}
                </h2>
                <div className="text-xs text-slate-500 mt-0.5">
                  Makes {selected.servings} servings · Prep {selected.prep_minutes}m · Cook{' '}
                  {selected.cook_minutes}m
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-2 text-center bg-emerald-50/70 dark:bg-emerald-950/40 p-3 rounded-2xl">
              {[
                ['kcal', selected.calories_per_serving],
                ['Protein', `${selected.protein_per_serving}g`],
                ['Carbs', `${selected.carbs_per_serving}g`],
                ['Fat', `${selected.fat_per_serving}g`],
                ['Fiber', `${selected.fiber_per_serving}g`],
              ].map(([l, v]) => (
                <div key={String(l)}>
                  <div className="font-bold text-sm text-slate-900 dark:text-white">{v}</div>
                  <div className="text-[10px] text-slate-500">{l}</div>
                </div>
              ))}
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase text-slate-400 mb-1.5">Ingredients</h3>
              <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200">
                {selected.ingredients.map((ing, i) => (
                  <li key={i} className="flex justify-between">
                    <span>• {ing.name}</span>
                    <span className="text-slate-400 text-xs">{ing.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>

            {selected.instructions.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase text-slate-400 mb-1.5">Steps</h3>
                <ol className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-decimal pl-4">
                  {selected.instructions.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex gap-2 items-center">
                <select
                  value={logMeal}
                  onChange={(e) => setLogMeal(e.target.value as MealType)}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold dark:text-white"
                >
                  <option value="breakfast">Breakfast</option>
                  <option value="lunch">Lunch</option>
                  <option value="dinner">Dinner</option>
                  <option value="snack">Snack</option>
                </select>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  value={logServings}
                  onChange={(e) => setLogServings(e.target.value)}
                  className="w-20 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleLogRecipe}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                >
                  Log {logServings} Serving
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleSendToGrocery(selected.id)}
                className="w-full py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <ShoppingCart className="w-3.5 h-3.5" /> Add Ingredients to Grocery List
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center">
          <form
            onSubmit={handleImportRecipe}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" /> AI Recipe Importer
              </h2>
              <button type="button" onClick={() => setShowImport(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            {importErr && (
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs">{importErr}</div>
            )}
            <input
              type="url"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="Paste recipe URL (https://...)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
            />
            <textarea
              rows={4}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Or paste recipe ingredients & steps here..."
              className="w-full p-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
            />
            <button
              type="submit"
              disabled={importing || (!importUrl.trim() && !importText.trim())}
              className="w-full py-3 rounded-2xl bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {importing && <Loader2 className="w-4 h-4 animate-spin" />}
              {importing ? 'Calculating Macros...' : 'Import & Calculate Macros'}
            </button>
          </form>
        </div>
      )}

      {/* Manual Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center">
          <form
            onSubmit={handleCreateRecipe}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 space-y-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 dark:text-white">New Household Recipe</h2>
              <button type="button" onClick={() => setShowCreate(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Recipe Title"
              className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm dark:text-white"
            />
            <input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Short description"
              className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
            />
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label>
                Servings
                <input
                  type="number"
                  value={newServings}
                  onChange={(e) => setNewServings(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label>
                kcal / srv
                <input
                  type="number"
                  value={newCal}
                  onChange={(e) => setNewCal(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label>
                Protein (g)
                <input
                  type="number"
                  value={newProt}
                  onChange={(e) => setNewProt(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label>
                Carbs (g)
                <input
                  type="number"
                  value={newCarb}
                  onChange={(e) => setNewCarb(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label>
                Fat (g)
                <input
                  type="number"
                  value={newFat}
                  onChange={(e) => setNewFat(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label>
                Fiber (g)
                <input
                  type="number"
                  value={newFiber}
                  onChange={(e) => setNewFiber(e.target.value)}
                  className="w-full mt-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 dark:text-white"
                />
              </label>
            </div>
            <div className="flex gap-4 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={newPlant}
                  onChange={(e) => setNewPlant(e.target.checked)}
                  className="accent-emerald-600"
                />
                Plant-Based
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={newAnti}
                  onChange={(e) => setNewAnti(e.target.checked)}
                  className="accent-emerald-600"
                />
                Anti-Inflammatory
              </label>
            </div>
            <textarea
              rows={3}
              value={newIngs}
              onChange={(e) => setNewIngs(e.target.value)}
              placeholder="Ingredients (one per line)"
              className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
            />
            <textarea
              rows={3}
              value={newSteps}
              onChange={(e) => setNewSteps(e.target.value)}
              placeholder="Instructions (one step per line)"
              className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs dark:text-white"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-2xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Save Recipe
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
