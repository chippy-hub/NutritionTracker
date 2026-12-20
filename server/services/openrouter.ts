import { getAppSetting } from '../db.js';
import type { DietProfile } from '../types.js';

export class AINotConfiguredError extends Error {
  constructor() {
    super(
      'OpenRouter API key is not configured yet. Ask the admin to add it in Profile → AI Settings (or set OPENROUTER_API_KEY in .env).'
    );
    this.name = 'AINotConfiguredError';
  }
}

export function getOpenRouterConfig(): { apiKey: string | null; model: string } {
  const apiKey =
    (process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim()) ||
    getAppSetting('openrouter_api_key') ||
    null;
  const model =
    (process.env.OPENROUTER_MODEL && process.env.OPENROUTER_MODEL.trim()) ||
    getAppSetting('openrouter_model') ||
    'google/gemini-2.5-flash';
  return { apiKey, model };
}

function dietProfilePromptHint(profile: DietProfile): string {
  switch (profile) {
    case 'plant_anti_inflammatory':
      return 'User follows a 100% plant-based / anti-inflammatory diet (no meat, poultry, fish, dairy, eggs, or honey; favors whole plants, berries, leafy greens, omega-3 seeds, turmeric, ginger, olive oil, legumes).';
    case 'high_protein':
      return 'User prioritizes high protein intake.';
    case 'mediterranean':
      return 'User follows a Mediterranean eating style.';
    case 'keto':
      return 'User follows a low-carb ketogenic diet.';
    default:
      return 'User follows a balanced nutrition plan.';
  }
}

function extractJSON(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const startObj = candidate.indexOf('{');
    const endObj = candidate.lastIndexOf('}');
    if (startObj !== -1 && endObj > startObj) {
      return JSON.parse(candidate.slice(startObj, endObj + 1));
    }
    throw new Error('AI response was not valid JSON');
  }
}

async function callOpenRouterJSON<T>(
  messages: Array<{
    role: 'system' | 'user';
    content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
  }>,
  maxTokens = 1400
): Promise<T> {
  const { apiKey, model } = getOpenRouterConfig();
  if (!apiKey) {
    throw new AINotConfiguredError();
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);

  try {
    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'https://cal-track.local',
        'X-Title': 'Cal-Track',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages,
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`OpenRouter error (${resp.status}): ${text.slice(0, 240)}`);
    }

    const json = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('OpenRouter returned an empty response');
    }
    return extractJSON(content) as T;
  } finally {
    clearTimeout(timer);
  }
}

export interface ParsedMealItem {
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

export async function parseMealText(
  text: string,
  dietProfile: DietProfile
): Promise<{ items: ParsedMealItem[]; note: string }> {
  const result = await callOpenRouterJSON<{ items?: ParsedMealItem[]; note?: string }>([
    {
      role: 'system',
      content: `You are a precise nutritionist for Cal-Track. Parse the user's natural language meal description into individual food items with realistic calorie and macro estimates.
${dietProfilePromptHint(dietProfile)}
Return ONLY valid JSON with shape:
{
  "items": [
    {
      "name": "string",
      "brand": "string or null",
      "serving_label": "e.g. 2 scoops (90g) or 1 cup",
      "calories": number,
      "protein": number,
      "carbs": number,
      "fat": number,
      "fiber": number,
      "is_plant_based": boolean,
      "is_anti_inflammatory": boolean
    }
  ],
  "note": "short 1-sentence helpful note"
}`,
    },
    { role: 'user', content: text },
  ]);

  return {
    items: Array.isArray(result.items) ? result.items : [],
    note: result.note || '',
  };
}

export async function analyzePlatePhoto(
  base64DataUrl: string,
  caption: string,
  dietProfile: DietProfile
): Promise<{ items: ParsedMealItem[]; confidence: string; note: string }> {
  const result = await callOpenRouterJSON<{
    items?: ParsedMealItem[];
    confidence?: string;
    note?: string;
  }>([
    {
      role: 'system',
      content: `You are a visual nutrition estimation assistant for Cal-Track. Identify every visible food item on the plate/bowl/cup, estimate portion size, calories, protein, carbs, fat, and fiber.
${dietProfilePromptHint(dietProfile)}
Return ONLY valid JSON:
{
  "items": [
    {
      "name": "string",
      "brand": null,
      "serving_label": "estimated portion e.g. 1 cup / 150g",
      "calories": number,
      "protein": number,
      "carbs": number,
      "fat": number,
      "fiber": number,
      "is_plant_based": boolean,
      "is_anti_inflammatory": boolean
    }
  ],
  "confidence": "high" | "medium" | "low",
  "note": "brief visual estimation note"
}`,
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: caption
            ? `Analyze this meal photo. User note: ${caption}`
            : 'Analyze this meal photo and list each food item with nutrition estimates.',
        },
        { type: 'image_url', image_url: { url: base64DataUrl } },
      ],
    },
  ]);

  return {
    items: Array.isArray(result.items) ? result.items : [],
    confidence: result.confidence || 'medium',
    note: result.note || '',
  };
}

export interface ScannedLabelResult {
  name: string;
  brand: string | null;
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
}

export async function scanNutritionLabel(
  base64DataUrl: string,
  hintName?: string
): Promise<ScannedLabelResult> {
  const result = await callOpenRouterJSON<ScannedLabelResult>([
    {
      role: 'system',
      content: `Extract exact Nutrition Facts from the package photo.
Return ONLY valid JSON:
{
  "name": "product name if visible or reasonable label",
  "brand": "brand or null",
  "serving_size": number,
  "serving_unit": "e.g. g, ml, scoop, bar, cup",
  "calories": number,
  "protein": number,
  "carbs": number,
  "fat": number,
  "fiber": number,
  "sugar": number,
  "sodium_mg": number,
  "is_plant_based": boolean,
  "is_anti_inflammatory": boolean
}`,
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: hintName
            ? `Read this Nutrition Facts label. Product hint: ${hintName}`
            : 'Read this Nutrition Facts label accurately.',
        },
        { type: 'image_url', image_url: { url: base64DataUrl } },
      ],
    },
  ]);

  return {
    name: result.name || hintName || 'Scanned Packaged Food',
    brand: result.brand || null,
    serving_size: Number(result.serving_size) || 1,
    serving_unit: result.serving_unit || 'serving',
    calories: Number(result.calories) || 0,
    protein: Number(result.protein) || 0,
    carbs: Number(result.carbs) || 0,
    fat: Number(result.fat) || 0,
    fiber: Number(result.fiber) || 0,
    sugar: Number(result.sugar) || 0,
    sodium_mg: Number(result.sodium_mg) || 0,
    is_plant_based: Boolean(result.is_plant_based),
    is_anti_inflammatory: Boolean(result.is_anti_inflammatory),
  };
}

export interface MenuRecommendation {
  dish: string;
  estimated_calories: number;
  estimated_protein: number;
  estimated_carbs: number;
  estimated_fat: number;
  why_it_fits: string;
  customization_tip: string;
  is_plant_based: boolean;
  is_anti_inflammatory: boolean;
}

export async function analyzeRestaurantMenu(input: {
  base64DataUrl?: string | null;
  menuText?: string | null;
  remainingCalories: number;
  remainingProtein: number;
  dietProfile: DietProfile;
}): Promise<{ recommendations: MenuRecommendation[]; summary: string }> {
  const userContent: Array<{ type: string; text?: string; image_url?: { url: string } }> = [
    {
      type: 'text',
      text: `Remaining budget today: ${Math.round(input.remainingCalories)} kcal and ${Math.round(input.remainingProtein)}g protein.
${dietProfilePromptHint(input.dietProfile)}
${input.menuText ? `\nMenu text:\n${input.menuText}` : '\nAnalyze the menu image provided.'}`,
    },
  ];
  if (input.base64DataUrl) {
    userContent.push({ type: 'image_url', image_url: { url: input.base64DataUrl } });
  }

  const result = await callOpenRouterJSON<{
    recommendations?: MenuRecommendation[];
    summary?: string;
  }>([
    {
      role: 'system',
      content: `You are a restaurant menu helper for Cal-Track. Pick the best 3-5 dishes from the menu that fit the user's remaining calorie/protein budget AND strictly respect their diet profile (especially if 100% plant-based / anti-inflammatory).
Return ONLY valid JSON:
{
  "summary": "short encouraging 1-2 sentence overview",
  "recommendations": [
    {
      "dish": "Dish name from menu",
      "estimated_calories": number,
      "estimated_protein": number,
      "estimated_carbs": number,
      "estimated_fat": number,
      "why_it_fits": "1 sentence why it fits budget and goals",
      "customization_tip": "e.g. ask for dressing on the side or swap cheese for avocado",
      "is_plant_based": boolean,
      "is_anti_inflammatory": boolean
    }
  ]
}`,
    },
    { role: 'user', content: userContent },
  ]);

  return {
    recommendations: Array.isArray(result.recommendations) ? result.recommendations : [],
    summary: result.summary || '',
  };
}

export interface ImportedRecipe {
  title: string;
  description: string;
  servings: number;
  prep_minutes: number;
  cook_minutes: number;
  diet_tags: string[];
  is_plant_based: boolean;
  is_anti_inflammatory: boolean;
  calories_per_serving: number;
  protein_per_serving: number;
  carbs_per_serving: number;
  fat_per_serving: number;
  fiber_per_serving: number;
  ingredients: Array<{ name: string; quantity: string; category: string }>;
  instructions: string[];
}

export async function importRecipeFromInput(input: {
  url?: string;
  text?: string;
}): Promise<ImportedRecipe> {
  let rawText = input.text || '';

  if (input.url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(input.url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Cal-Track Recipe Importer/1.0',
        },
      });
      if (!resp.ok) {
        throw new Error(`Could not fetch recipe URL (${resp.status})`);
      }
      const html = await resp.text();
      const stripped = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 18000);
      rawText = `URL: ${input.url}\n\nExtracted page text:\n${stripped}`;
    } finally {
      clearTimeout(timer);
    }
  }

  const result = await callOpenRouterJSON<ImportedRecipe>(
    [
      {
        role: 'system',
        content: `Extract a clean structured recipe and compute accurate per-serving nutrition macros.
Categorize each ingredient into one of: "Produce", "Pantry", "Refrigerated", "Frozen", "Bakery", "Other".
Return ONLY valid JSON:
{
  "title": "string",
  "description": "1-2 sentences",
  "servings": number,
  "prep_minutes": number,
  "cook_minutes": number,
  "diet_tags": ["Plant-Based", "Anti-Inflammatory", etc.],
  "is_plant_based": boolean,
  "is_anti_inflammatory": boolean,
  "calories_per_serving": number,
  "protein_per_serving": number,
  "carbs_per_serving": number,
  "fat_per_serving": number,
  "fiber_per_serving": number,
  "ingredients": [{ "name": "string", "quantity": "string", "category": "Produce|Pantry|Refrigerated|Frozen|Bakery|Other" }],
  "instructions": ["step 1", "step 2"]
}`,
      },
      { role: 'user', content: rawText },
    ],
    2000
  );

  return {
    title: result.title || 'Imported Recipe',
    description: result.description || '',
    servings: Math.max(1, Number(result.servings) || 2),
    prep_minutes: Math.max(0, Number(result.prep_minutes) || 10),
    cook_minutes: Math.max(0, Number(result.cook_minutes) || 15),
    diet_tags: Array.isArray(result.diet_tags) ? result.diet_tags : [],
    is_plant_based: Boolean(result.is_plant_based),
    is_anti_inflammatory: Boolean(result.is_anti_inflammatory),
    calories_per_serving: Math.round(Number(result.calories_per_serving) || 0),
    protein_per_serving: Math.round(Number(result.protein_per_serving) || 0),
    carbs_per_serving: Math.round(Number(result.carbs_per_serving) || 0),
    fat_per_serving: Math.round(Number(result.fat_per_serving) || 0),
    fiber_per_serving: Math.round(Number(result.fiber_per_serving) || 0),
    ingredients: Array.isArray(result.ingredients) ? result.ingredients : [],
    instructions: Array.isArray(result.instructions) ? result.instructions : [],
  };
}
