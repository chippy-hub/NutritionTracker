import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';

const router = Router();

interface RecipeRow {
  id: string;
  user_id: string;
  household_id: string | null;
  visibility: string;
  title: string;
  description: string | null;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  diet_tags_json: string;
  is_plant_based: number;
  is_anti_inflammatory: number;
  calories_per_serving: number;
  protein_per_serving: number;
  carbs_per_serving: number;
  fat_per_serving: number;
  fiber_per_serving: number;
  ingredients_json: string;
  instructions_json: string;
  source_url: string | null;
  photo_path: string | null;
  created_at: string;
  author_name?: string;
}

function formatRecipe(r: RecipeRow) {
  return {
    id: r.id,
    user_id: r.user_id,
    author_name: r.author_name || 'Member',
    household_id: r.household_id,
    visibility: r.visibility,
    title: r.title,
    description: r.description,
    servings: r.servings,
    prep_minutes: r.prep_minutes,
    cook_minutes: r.cook_minutes,
    diet_tags: JSON.parse(r.diet_tags_json || '[]') as string[],
    is_plant_based: Boolean(r.is_plant_based),
    is_anti_inflammatory: Boolean(r.is_anti_inflammatory),
    calories_per_serving: Math.round(r.calories_per_serving),
    protein_per_serving: Math.round(r.protein_per_serving * 10) / 10,
    carbs_per_serving: Math.round(r.carbs_per_serving * 10) / 10,
    fat_per_serving: Math.round(r.fat_per_serving * 10) / 10,
    fiber_per_serving: Math.round(r.fiber_per_serving * 10) / 10,
    ingredients: JSON.parse(r.ingredients_json || '[]') as Array<{
      name: string;
      quantity: string;
      category: string;
    }>,
    instructions: JSON.parse(r.instructions_json || '[]') as string[],
    source_url: r.source_url,
    created_at: r.created_at,
  };
}

router.get('/', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const hid = req.user!.household_id;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const plantBased = req.query.plantBased === 'true';
  const antiInflam = req.query.antiInflammatory === 'true';
  const mineOnly = req.query.mine === 'true';

  let sql = `
    SELECT r.*, u.name as author_name
    FROM recipes r
    LEFT JOIN users u ON u.id = r.user_id
    WHERE (
      r.user_id = ?
      OR r.visibility = 'group'
      ${hid ? "OR (r.household_id = ? AND r.visibility = 'household')" : ''}
    )
  `;
  const params: Array<string> = [uid];
  if (hid) params.push(hid);

  if (mineOnly) {
    sql += ' AND r.user_id = ?';
    params.push(uid);
  }
  if (plantBased) {
    sql += ' AND r.is_plant_based = 1';
  }
  if (antiInflam) {
    sql += ' AND r.is_anti_inflammatory = 1';
  }
  sql += ' ORDER BY r.created_at DESC';

  const rows = db.prepare(sql).all(...params) as unknown as RecipeRow[];
  let recipes = rows.map(formatRecipe);

  if (search) {
    recipes = recipes.filter(
      (r) =>
        r.title.toLowerCase().includes(search) ||
        (r.description || '').toLowerCase().includes(search) ||
        r.diet_tags.some((t) => t.toLowerCase().includes(search))
    );
  }

  res.json({ recipes });
});

const recipeSchema = z.object({
  title: z.string().min(1).max(140),
  description: z.string().max(600).nullable().optional(),
  servings: z.number().int().min(1).max(40).default(4),
  prep_minutes: z.number().int().min(0).max(300).default(15),
  cook_minutes: z.number().int().min(0).max(600).default(20),
  visibility: z.enum(['private', 'household', 'group']).default('household'),
  diet_tags: z.array(z.string()).default([]),
  is_plant_based: z.boolean().default(false),
  is_anti_inflammatory: z.boolean().default(false),
  calories_per_serving: z.number().min(0),
  protein_per_serving: z.number().min(0).default(0),
  carbs_per_serving: z.number().min(0).default(0),
  fat_per_serving: z.number().min(0).default(0),
  fiber_per_serving: z.number().min(0).default(0),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1),
        quantity: z.string().default(''),
        category: z.string().default('Produce'),
      })
    )
    .default([]),
  instructions: z.array(z.string()).default([]),
  source_url: z.string().nullable().optional(),
});

router.post('/', requireAuth, (req: AuthedRequest, res) => {
  const parsed = recipeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recipe data' });
    return;
  }
  const d = parsed.data;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO recipes (
      id, user_id, household_id, visibility, title, description, servings,
      prep_minutes, cook_minutes, diet_tags_json, is_plant_based, is_anti_inflammatory,
      calories_per_serving, protein_per_serving, carbs_per_serving, fat_per_serving, fiber_per_serving,
      ingredients_json, instructions_json, source_url, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.user!.id,
    req.user!.household_id,
    d.visibility,
    d.title.trim(),
    d.description?.trim() || null,
    d.servings,
    d.prep_minutes,
    d.cook_minutes,
    JSON.stringify(d.diet_tags),
    d.is_plant_based ? 1 : 0,
    d.is_anti_inflammatory ? 1 : 0,
    d.calories_per_serving,
    d.protein_per_serving,
    d.carbs_per_serving,
    d.fat_per_serving,
    d.fiber_per_serving,
    JSON.stringify(d.ingredients),
    JSON.stringify(d.instructions),
    d.source_url || null,
    now
  );

  const row = db
    .prepare('SELECT r.*, u.name as author_name FROM recipes r LEFT JOIN users u ON u.id = r.user_id WHERE r.id = ?')
    .get(id) as unknown as RecipeRow;
  res.status(201).json({ recipe: formatRecipe(row) });
});

router.put('/:id', requireAuth, (req: AuthedRequest, res) => {
  const existing = db
    .prepare('SELECT * FROM recipes WHERE id = ?')
    .get(String(req.params.id)) as RecipeRow | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Recipe not found' });
    return;
  }
  if (existing.user_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Only the recipe author can edit this recipe' });
    return;
  }
  const parsed = recipeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recipe data' });
    return;
  }
  const d = parsed.data;
  db.prepare(`
    UPDATE recipes SET
      visibility = ?, title = ?, description = ?, servings = ?,
      prep_minutes = ?, cook_minutes = ?, diet_tags_json = ?,
      is_plant_based = ?, is_anti_inflammatory = ?,
      calories_per_serving = ?, protein_per_serving = ?, carbs_per_serving = ?,
      fat_per_serving = ?, fiber_per_serving = ?, ingredients_json = ?, instructions_json = ?
    WHERE id = ?
  `).run(
    d.visibility,
    d.title.trim(),
    d.description?.trim() || null,
    d.servings,
    d.prep_minutes,
    d.cook_minutes,
    JSON.stringify(d.diet_tags),
    d.is_plant_based ? 1 : 0,
    d.is_anti_inflammatory ? 1 : 0,
    d.calories_per_serving,
    d.protein_per_serving,
    d.carbs_per_serving,
    d.fat_per_serving,
    d.fiber_per_serving,
    JSON.stringify(d.ingredients),
    JSON.stringify(d.instructions),
    existing.id
  );
  const row = db
    .prepare('SELECT r.*, u.name as author_name FROM recipes r LEFT JOIN users u ON u.id = r.user_id WHERE r.id = ?')
    .get(existing.id) as unknown as RecipeRow;
  res.json({ recipe: formatRecipe(row) });
});

router.delete('/:id', requireAuth, (req: AuthedRequest, res) => {
  const existing = db.prepare('SELECT user_id FROM recipes WHERE id = ?').get(String(req.params.id)) as
    | { user_id: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Recipe not found' });
    return;
  }
  if (existing.user_id !== req.user!.id && req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Only the recipe author can delete this recipe' });
    return;
  }
  db.prepare('DELETE FROM recipes WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

router.post('/:id/log', requireAuth, (req: AuthedRequest, res) => {
  const recipe = db
    .prepare('SELECT * FROM recipes WHERE id = ?')
    .get(String(req.params.id)) as RecipeRow | undefined;
  if (!recipe) {
    res.status(404).json({ error: 'Recipe not found' });
    return;
  }

  const servings = Number(req.body?.servings) > 0 ? Number(req.body.servings) : 1;
  const mealType =
    typeof req.body?.meal_type === 'string' &&
    ['breakfast', 'lunch', 'dinner', 'snack'].includes(req.body.meal_type)
      ? req.body.meal_type
      : 'dinner';
  const logDate =
    typeof req.body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date)
      ? req.body.date
      : new Date().toISOString().slice(0, 10);

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO food_logs (
      id, user_id, log_date, meal_type, food_id, recipe_id, name, brand,
      servings, serving_label, calories, protein, carbs, fat, fiber,
      is_plant_based, is_anti_inflammatory, source, logged_at
    ) VALUES (?, ?, ?, ?, NULL, ?, ?, 'Recipe', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recipe', ?)
  `).run(
    id,
    req.user!.id,
    logDate,
    mealType,
    recipe.id,
    recipe.title,
    servings,
    `${servings} serving${servings === 1 ? '' : 's'}`,
    Math.round(recipe.calories_per_serving * servings),
    Math.round(recipe.protein_per_serving * servings * 10) / 10,
    Math.round(recipe.carbs_per_serving * servings * 10) / 10,
    Math.round(recipe.fat_per_serving * servings * 10) / 10,
    Math.round(recipe.fiber_per_serving * servings * 10) / 10,
    recipe.is_plant_based,
    recipe.is_anti_inflammatory,
    now
  );

  const created = db.prepare('SELECT * FROM food_logs WHERE id = ?').get(id);
  res.status(201).json({ log: created });
});

router.post('/:id/to-grocery', requireAuth, (req: AuthedRequest, res) => {
  const recipe = db
    .prepare('SELECT * FROM recipes WHERE id = ?')
    .get(String(req.params.id)) as RecipeRow | undefined;
  if (!recipe) {
    res.status(404).json({ error: 'Recipe not found' });
    return;
  }

  const ingredients = JSON.parse(recipe.ingredients_json || '[]') as Array<{
    name: string;
    quantity?: string;
    category?: string;
  }>;

  const insert = db.prepare(`
    INSERT INTO grocery_items (id, household_id, user_id, name, quantity, category, recipe_id, checked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    for (const ing of ingredients) {
      if (!ing.name?.trim()) continue;
      insert.run(
        crypto.randomUUID(),
        req.user!.household_id,
        req.user!.id,
        ing.name.trim(),
        ing.quantity?.trim() || null,
        ing.category?.trim() || 'Produce',
        recipe.id,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.status(201).json({ added: ingredients.length });
});

// Shared Household Grocery List
export const groceryRouter = Router();

groceryRouter.get('/', requireAuth, (req: AuthedRequest, res) => {
  const hid = req.user!.household_id;
  const items = hid
    ? db
        .prepare(
          'SELECT * FROM grocery_items WHERE household_id = ? OR (household_id IS NULL AND user_id = ?) ORDER BY checked ASC, category ASC, created_at DESC'
        )
        .all(hid, req.user!.id)
    : db
        .prepare(
          'SELECT * FROM grocery_items WHERE user_id = ? ORDER BY checked ASC, category ASC, created_at DESC'
        )
        .all(req.user!.id);

  res.json({ items });
});

groceryRouter.post('/', requireAuth, (req: AuthedRequest, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name) {
    res.status(400).json({ error: 'Item name is required' });
    return;
  }
  const quantity = typeof req.body?.quantity === 'string' ? req.body.quantity.trim() : null;
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : 'Produce';
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO grocery_items (id, household_id, user_id, name, quantity, category, recipe_id, checked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?)
  `).run(id, req.user!.household_id, req.user!.id, name, quantity, category, now);

  const item = db.prepare('SELECT * FROM grocery_items WHERE id = ?').get(id);
  res.status(201).json({ item });
});

groceryRouter.put('/:id', requireAuth, (req: AuthedRequest, res) => {
  const checked = req.body?.checked ? 1 : 0;
  const hid = req.user!.household_id;
  const itemId = String(req.params.id);
  if (hid) {
    db.prepare(
      'UPDATE grocery_items SET checked = ? WHERE id = ? AND (household_id = ? OR user_id = ?)'
    ).run(checked, itemId, hid, req.user!.id);
  } else {
    db.prepare('UPDATE grocery_items SET checked = ? WHERE id = ? AND user_id = ?').run(
      checked,
      itemId,
      req.user!.id
    );
  }
  const item = db.prepare('SELECT * FROM grocery_items WHERE id = ?').get(itemId);
  res.json({ item });
});

groceryRouter.delete('/clear-checked', requireAuth, (req: AuthedRequest, res) => {
  const hid = req.user!.household_id;
  if (hid) {
    db.prepare(
      'DELETE FROM grocery_items WHERE checked = 1 AND (household_id = ? OR user_id = ?)'
    ).run(hid, req.user!.id);
  } else {
    db.prepare('DELETE FROM grocery_items WHERE checked = 1 AND user_id = ?').run(req.user!.id);
  }
  res.json({ ok: true });
});

groceryRouter.delete('/:id', requireAuth, (req: AuthedRequest, res) => {
  const hid = req.user!.household_id;
  const itemId = String(req.params.id);
  if (hid) {
    db.prepare(
      'DELETE FROM grocery_items WHERE id = ? AND (household_id = ? OR user_id = ?)'
    ).run(itemId, hid, req.user!.id);
  } else {
    db.prepare('DELETE FROM grocery_items WHERE id = ? AND user_id = ?').run(
      itemId,
      req.user!.id
    );
  }
  res.json({ ok: true });
});

export default router;
