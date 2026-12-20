import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { UPLOADS_DIR } from './db.js';
import authRoutes from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import foodsRoutes from './routes/foods.js';
import diaryRoutes from './routes/diary.js';
import recipesRoutes, { groceryRouter } from './routes/recipes.js';
import progressRoutes from './routes/progress.js';
import healthSyncRoutes from './routes/healthSync.js';
import aiRoutes from './routes/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '15mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'Cal-Track', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/foods', foodsRoutes);
app.use('/api/diary', diaryRoutes);
app.use('/api/recipes', recipesRoutes);
app.use('/api/grocery', groceryRouter);
app.use('/api/progress', progressRoutes);
app.use('/api/health-sync', healthSyncRoutes);
app.use('/api/ai', aiRoutes);

app.use('/uploads', express.static(UPLOADS_DIR));

// Serve built Vite client in production (or when dist/client exists)
const clientDist = path.resolve(__dirname, '..', 'client');
const clientDistFallback = path.resolve(process.cwd(), 'dist', 'client');
const staticDir = fs.existsSync(clientDist)
  ? clientDist
  : fs.existsSync(clientDistFallback)
  ? clientDistFallback
  : null;

if (staticDir && process.env.NODE_ENV !== 'development') {
  app.use(express.static(staticDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      next();
      return;
    }
    res.sendFile(path.join(staticDir, 'index.html'));
  });
}

const port = Number(process.env.PORT || 3001);
app.listen(port, '0.0.0.0', () => {
  console.log(`Cal-Track server listening on http://0.0.0.0:${port}`);
});
