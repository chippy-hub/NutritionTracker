import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db, seedStarterRecipesForAdmin } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  setSessionCookie,
  SESSION_COOKIE_NAME,
  requireAuth,
  requireAdmin,
  type AuthedRequest,
} from '../auth.js';
import { sanitizeUser, type UserRow } from '../types.js';

const router = Router();

router.get('/status', (_req, res) => {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  res.json({ hasUsers: row.cnt > 0 });
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(1).max(80),
  inviteCode: z.string().optional(),
});

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const existingUser = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existingUser) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  const isFirstUser = countRow.cnt === 0;

  let inviteCodeUsed: string | null = null;
  if (!isFirstUser) {
    const code = (parsed.data.inviteCode || '').trim().toUpperCase();
    if (!code) {
      res.status(403).json({ error: 'An invite code is required to join Cal-Track' });
      return;
    }
    const invite = db
      .prepare('SELECT code, used_by FROM invite_codes WHERE code = ?')
      .get(code) as { code: string; used_by: string | null } | undefined;
    if (!invite || invite.used_by) {
      res.status(403).json({ error: 'Invite code is invalid or has already been used' });
      return;
    }
    inviteCodeUsed = invite.code;
  }

  const userId = crypto.randomUUID();
  const syncToken = crypto.randomBytes(24).toString('hex');
  const passwordHash = hashPassword(parsed.data.password);
  const now = new Date().toISOString();
  const role = isFirstUser ? 'admin' : 'member';

  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO users (
        id, email, password_hash, name, role, health_sync_token, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(userId, email, passwordHash, parsed.data.name.trim(), role, syncToken, now);

    if (inviteCodeUsed) {
      db.prepare('UPDATE invite_codes SET used_by = ? WHERE code = ?').run(
        userId,
        inviteCodeUsed
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  if (isFirstUser) {
    seedStarterRecipesForAdmin(userId, null);
  }

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as UserRow;
  setSessionCookie(req, res, userId);
  res.status(201).json({ user: sanitizeUser(row) });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as
    | UserRow
    | undefined;
  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  setSessionCookie(req, res, row.id);
  res.json({ user: sanitizeUser(row) });
});

router.post('/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

router.get('/invites', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT i.code, i.label, i.created_at, i.used_by, u.name as used_by_name
       FROM invite_codes i
       LEFT JOIN users u ON u.id = i.used_by
       ORDER BY i.created_at DESC`
    )
    .all();
  res.json({ invites: rows });
});

router.post('/invites', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 60) : null;
  const code = `CAL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  db.prepare(
    'INSERT INTO invite_codes (code, label, created_by, used_by, created_at) VALUES (?, ?, ?, NULL, ?)'
  ).run(code, label || null, req.user!.id, now);

  res.status(201).json({ invite: { code, label, used_by: null, created_at: now } });
});

router.delete('/invites/:code', requireAuth, requireAdmin, (req, res) => {
  db.prepare('DELETE FROM invite_codes WHERE code = ? AND used_by IS NULL').run(
    String(req.params.code)
  );
  res.json({ ok: true });
});

export default router;
