import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { requireAuth, type AuthedRequest } from '../auth.js';
import {
  AINotConfiguredError,
  analyzePlatePhoto,
  analyzeRestaurantMenu,
  getOpenRouterConfig,
  importRecipeFromInput,
  parseMealText,
  scanNutritionLabel,
} from '../services/openrouter.js';

const router = Router();

function handleAIError(err: unknown, res: import('express').Response) {
  if (err instanceof AINotConfiguredError) {
    res.status(400).json({ error: err.message, code: 'AI_NOT_CONFIGURED' });
    return;
  }
  const message = err instanceof Error ? err.message : 'AI request failed';
  res.status(502).json({ error: message });
}

router.get('/status', requireAuth, (_req, res) => {
  const { apiKey, model } = getOpenRouterConfig();
  res.json({ configured: Boolean(apiKey), model });
});

router.post('/parse-meal', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({ text: z.string().min(2).max(1200) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please describe what you ate' });
    return;
  }
  try {
    const result = await parseMealText(parsed.data.text, req.user!.diet_profile);
    res.json(result);
  } catch (err) {
    handleAIError(err, res);
  }
});

router.post('/analyze-photo', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    imageDataUrl: z.string().min(20),
    caption: z.string().max(400).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid meal photo is required' });
    return;
  }
  try {
    const result = await analyzePlatePhoto(
      parsed.data.imageDataUrl,
      parsed.data.caption || '',
      req.user!.diet_profile
    );
    res.json(result);
  } catch (err) {
    handleAIError(err, res);
  }
});

router.post('/scan-label', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    imageDataUrl: z.string().min(20),
    hintName: z.string().max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Nutrition label image is required' });
    return;
  }
  try {
    const result = await scanNutritionLabel(parsed.data.imageDataUrl, parsed.data.hintName);
    res.json({ label: result });
  } catch (err) {
    handleAIError(err, res);
  }
});

router.post('/analyze-menu', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    imageDataUrl: z.string().nullable().optional(),
    menuText: z.string().max(8000).nullable().optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.imageDataUrl && !parsed.data.menuText?.trim())) {
    res.status(400).json({ error: 'Upload a menu photo or paste menu text' });
    return;
  }

  const date = parsed.data.date || new Date().toISOString().slice(0, 10);
  const logged = db
    .prepare(
      'SELECT COALESCE(SUM(calories), 0) as cals, COALESCE(SUM(protein), 0) as prot FROM food_logs WHERE user_id = ? AND log_date = ?'
    )
    .get(req.user!.id, date) as { cals: number; prot: number };

  const remainingCalories = Math.max(150, req.user!.calorie_target - logged.cals);
  const remainingProtein = Math.max(10, req.user!.protein_target - logged.prot);

  try {
    const result = await analyzeRestaurantMenu({
      base64DataUrl: parsed.data.imageDataUrl,
      menuText: parsed.data.menuText,
      remainingCalories,
      remainingProtein,
      dietProfile: req.user!.diet_profile,
    });
    res.json({
      ...result,
      remainingCalories: Math.round(remainingCalories),
      remainingProtein: Math.round(remainingProtein),
    });
  } catch (err) {
    handleAIError(err, res);
  }
});

router.post('/import-recipe', requireAuth, async (req: AuthedRequest, res) => {
  const schema = z.object({
    url: z.string().url().optional(),
    text: z.string().max(15000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || (!parsed.data.url && !parsed.data.text?.trim())) {
    res.status(400).json({ error: 'Provide a valid recipe URL or paste recipe text' });
    return;
  }
  try {
    const recipe = await importRecipeFromInput(parsed.data);
    res.json({ recipe });
  } catch (err) {
    handleAIError(err, res);
  }
});

export default router;
