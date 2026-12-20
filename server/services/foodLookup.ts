import crypto from 'node:crypto';
import { db } from '../db.js';

export interface NormalizedFood {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  serving_size: number;
  serving_unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium_mg: number;
  is_plant_based: boolean;
  is_anti_inflammatory: boolean;
  source: string;
}

interface FoodRow {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  serving_size: number;
  serving_unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium_mg: number;
  is_plant_based: number;
  is_anti_inflammatory: number;
  source: string;
}

function mapFoodRow(r: FoodRow): NormalizedFood {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    barcode: r.barcode,
    serving_size: r.serving_size,
    serving_unit: r.serving_unit,
    calories: Math.round(r.calories),
    protein: Math.round(r.protein * 10) / 10,
    carbs: Math.round(r.carbs * 10) / 10,
    fat: Math.round(r.fat * 10) / 10,
    fiber: Math.round(r.fiber * 10) / 10,
    sugar: Math.round(r.sugar * 10) / 10,
    sodium_mg: Math.round(r.sodium_mg),
    is_plant_based: Boolean(r.is_plant_based),
    is_anti_inflammatory: Boolean(r.is_anti_inflammatory),
    source: r.source,
  };
}

function fetchWithTimeout(url: string, timeoutMs = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, {
    signal: controller.signal,
    headers: { 'User-Agent': 'Cal-Track/1.0 (self-hosted nutrition app)' },
  }).finally(() => clearTimeout(timer));
}

interface OFFProduct {
  code?: string;
  product_name?: string;
  brands?: string;
  serving_size?: string;
  ingredients_analysis_tags?: string[];
  nutriments?: Record<string, number | string | undefined>;
}

function normalizeOFFProduct(p: OFFProduct, barcodeFallback?: string): NormalizedFood | null {
  const name = (p.product_name || '').trim();
  if (!name) return null;
  const n = p.nutriments || {};
  const hasServing = n['energy-kcal_serving'] !== undefined;
  const kcal = Number(
    hasServing ? n['energy-kcal_serving'] : n['energy-kcal_100g'] ?? n['energy-kcal'] ?? 0
  );
  const protein = Number(
    hasServing ? n['proteins_serving'] : n['proteins_100g'] ?? n['proteins'] ?? 0
  );
  const carbs = Number(
    hasServing ? n['carbohydrates_serving'] : n['carbohydrates_100g'] ?? n['carbohydrates'] ?? 0
  );
  const fat = Number(hasServing ? n['fat_serving'] : n['fat_100g'] ?? n['fat'] ?? 0);
  const fiber = Number(hasServing ? n['fiber_serving'] : n['fiber_100g'] ?? n['fiber'] ?? 0);
  const sugar = Number(hasServing ? n['sugars_serving'] : n['sugars_100g'] ?? n['sugars'] ?? 0);
  const sodiumG = Number(
    hasServing ? n['sodium_serving'] : n['sodium_100g'] ?? n['sodium'] ?? 0
  );

  if (!Number.isFinite(kcal) || (kcal === 0 && protein === 0 && carbs === 0 && fat === 0)) {
    return null;
  }

  const tags = Array.isArray(p.ingredients_analysis_tags) ? p.ingredients_analysis_tags : [];
  const isPlantBased = tags.includes('en:vegan');
  const brand = p.brands ? p.brands.split(',')[0].trim() : null;

  return {
    id: `off:${p.code || barcodeFallback || crypto.randomUUID()}`,
    name,
    brand,
    barcode: p.code || barcodeFallback || null,
    serving_size: 1,
    serving_unit: hasServing && p.serving_size ? p.serving_size : '100g',
    calories: Math.round(kcal),
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    fiber: Math.round(fiber * 10) / 10,
    sugar: Math.round(sugar * 10) / 10,
    sodium_mg: Math.round(sodiumG * 1000),
    is_plant_based: isPlantBased,
    is_anti_inflammatory: false,
    source: 'openfoodfacts',
  };
}

async function searchOpenFoodFacts(query: string): Promise<NormalizedFood[]> {
  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
      query
    )}&search_simple=1&action=process&json=1&page_size=8&fields=code,product_name,brands,serving_size,nutriments,ingredients_analysis_tags`;
    const resp = await fetchWithTimeout(url, 3800);
    if (!resp.ok) return [];
    const data = (await resp.json()) as { products?: OFFProduct[] };
    const results: NormalizedFood[] = [];
    for (const p of data.products || []) {
      const normalized = normalizeOFFProduct(p);
      if (normalized) results.push(normalized);
    }
    return results;
  } catch {
    return [];
  }
}

async function searchUSDA(query: string): Promise<NormalizedFood[]> {
  try {
    const apiKey = process.env.USDA_API_KEY || 'DEMO_KEY';
    const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(
      apiKey
    )}&query=${encodeURIComponent(query)}&pageSize=6`;
    const resp = await fetchWithTimeout(url, 3800);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      foods?: Array<{
        fdcId: number;
        description: string;
        brandOwner?: string;
        servingSize?: number;
        servingSizeUnit?: string;
        foodNutrients?: Array<{ nutrientName?: string; nutrientNumber?: string; value?: number }>;
      }>;
    };

    const results: NormalizedFood[] = [];
    for (const item of data.foods || []) {
      const nutrients = item.foodNutrients || [];
      const findN = (nums: string[]) => {
        const hit = nutrients.find((n) => n.nutrientNumber && nums.includes(n.nutrientNumber));
        return Number(hit?.value || 0);
      };
      const kcal = findN(['208', '957', '958']);
      const protein = findN(['203']);
      const carbs = findN(['205']);
      const fat = findN(['204']);
      const fiber = findN(['291']);
      const sugar = findN(['269']);
      const sodium = findN(['307']);
      if (kcal <= 0 && protein <= 0 && carbs <= 0 && fat <= 0) continue;

      const unit = item.servingSize
        ? `${item.servingSize}${item.servingSizeUnit || 'g'}`
        : '100g';

      results.push({
        id: `usda:${item.fdcId}`,
        name: item.description,
        brand: item.brandOwner || null,
        barcode: null,
        serving_size: 1,
        serving_unit: unit,
        calories: Math.round(kcal),
        protein: Math.round(protein * 10) / 10,
        carbs: Math.round(carbs * 10) / 10,
        fat: Math.round(fat * 10) / 10,
        fiber: Math.round(fiber * 10) / 10,
        sugar: Math.round(sugar * 10) / 10,
        sodium_mg: Math.round(sodium),
        is_plant_based: false,
        is_anti_inflammatory: false,
        source: 'usda',
      });
    }
    return results;
  } catch {
    return [];
  }
}

export async function searchFoods(
  query: string,
  userId: string,
  plantBasedOnly = false
): Promise<NormalizedFood[]> {
  const q = query.trim();
  const like = `%${q}%`;
  const prefix = `${q}%`;

  let localSql = `
    SELECT * FROM foods
    WHERE (user_id IS NULL OR user_id = ?)
      AND (name LIKE ? OR COALESCE(brand, '') LIKE ?)
  `;
  if (plantBasedOnly) {
    localSql += ' AND is_plant_based = 1';
  }
  localSql += `
    ORDER BY
      CASE WHEN name LIKE ? THEN 0 ELSE 1 END,
      CASE WHEN user_id = ? THEN 0 ELSE 1 END,
      is_anti_inflammatory DESC,
      name ASC
    LIMIT 25
  `;

  const localRows = db
    .prepare(localSql)
    .all(userId, like, like, prefix, userId) as unknown as FoodRow[];
  const localFoods = localRows.map(mapFoodRow);

  if (q.length < 2) {
    return localFoods;
  }

  const [off, usda] = await Promise.all([searchOpenFoodFacts(q), searchUSDA(q)]);
  const seen = new Set(
    localFoods.map((f) => `${f.name.toLowerCase()}::${(f.brand || '').toLowerCase()}`)
  );

  const merged = [...localFoods];
  for (const ext of [...off, ...usda]) {
    if (plantBasedOnly && !ext.is_plant_based) continue;
    const key = `${ext.name.toLowerCase()}::${(ext.brand || '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(ext);
  }

  return merged.slice(0, 40);
}

export async function lookupBarcode(barcodeRaw: string): Promise<NormalizedFood | null> {
  const barcode = barcodeRaw.replace(/[^0-9A-Za-z-]/g, '').trim();
  if (!barcode) return null;

  const cached = db
    .prepare('SELECT * FROM foods WHERE barcode = ?')
    .get(barcode) as FoodRow | undefined;
  if (cached) return mapFoodRow(cached);

  try {
    const resp = await fetchWithTimeout(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
      5000
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { status?: number; product?: OFFProduct };
    if (data.status !== 1 || !data.product) return null;

    const normalized = normalizeOFFProduct(data.product, barcode);
    if (!normalized) return null;

    const newId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO foods (
        id, user_id, name, brand, barcode, serving_size, serving_unit,
        calories, protein, carbs, fat, fiber, sugar, sodium_mg,
        is_plant_based, is_anti_inflammatory, source, created_at
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'openfoodfacts', ?)
      ON CONFLICT(barcode) DO NOTHING
    `).run(
      newId,
      normalized.name,
      normalized.brand,
      barcode,
      normalized.serving_size,
      normalized.serving_unit,
      normalized.calories,
      normalized.protein,
      normalized.carbs,
      normalized.fat,
      normalized.fiber,
      normalized.sugar,
      normalized.sodium_mg,
      normalized.is_plant_based ? 1 : 0,
      normalized.is_anti_inflammatory ? 1 : 0,
      new Date().toISOString()
    );

    const saved = db
      .prepare('SELECT * FROM foods WHERE barcode = ?')
      .get(barcode) as FoodRow | undefined;
    return saved ? mapFoodRow(saved) : normalized;
  } catch {
    return null;
  }
}
