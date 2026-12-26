import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { SESSION_COOKIE_NAME, loadUserBranchMemberships, requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { getAppSettingsMap } from '../services/familyQueryService.js';
import type { PublicUser, UserRecord } from '../types/domain.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  generateToken,
  hashPassword,
  hashToken,
  newId,
  nowIso,
  verifyPassword,
} from '../utils/security.js';

export const authRouter = Router();

export async function createSessionCookie(
  res: import('express').Response,
  userId: string
): Promise<void> {
  const db = getDb();
  const rawToken = generateToken(32);
  const tokenHash = hashToken(rawToken);
  const ts = nowIso();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

  await db.execute(
    'INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    [tokenHash, userId, expiresAt, ts]
  );

  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 14 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

async function toPublicUserWithBranches(u: UserRecord): Promise<PublicUser> {
  const branchMemberships = await loadUserBranchMemberships(u.id);
  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.role,
    familyId: u.family_id || 'family_default',
    linkedPersonId: u.linked_person_id,
    branchMemberships,
    isActive: Boolean(u.is_active),
    createdAt: u.created_at,
  };
}

function toPublicUser(u: UserRecord): PublicUser {
  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.role,
    linkedPersonId: u.linked_person_id,
    isActive: Boolean(u.is_active),
    createdAt: u.created_at,
  };
}

authRouter.get(
  '/me',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const [settings, adminRow] = await Promise.all([
      getAppSettingsMap(db),
      db.queryOne<{ cnt: number | string }>(
        "SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND is_active = 1"
      ),
    ]);

    res.json({
      user: req.user || null,
      sampleDataActive: settings.sample_data_active === 'true',
      hasAdmin: Number(adminRow?.cnt ?? 0) > 0,
    });
  })
);

const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Please enter your password.'),
});

authRouter.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid sign-in details.' });
      return;
    }

    const db = getDb();
    const email = parsed.data.email.trim().toLowerCase();
    const user = await db.queryOne<UserRecord>('SELECT * FROM users WHERE LOWER(email) = ?', [
      email,
    ]);

    if (!user || !user.is_active || !verifyPassword(parsed.data.password, user.password_hash)) {
      res.status(401).json({ error: 'The email or password did not match our records.' });
      return;
    }

    await createSessionCookie(res, user.id);
    res.json({ user: await toPublicUserWithBranches(user) });
  })
);

const registerSchema = z.object({
  email: z.string().email('Please enter a valid email address.'),
  displayName: z.string().min(2, 'Please enter your name.').max(100),
  password: z.string().min(8, 'Please choose a password with at least 8 characters.'),
  inviteOrAccessCode: z.string().min(3, 'Please enter your family access code or invitation code.'),
});

authRouter.post(
  '/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.errors[0]?.message || 'Invalid registration details.' });
      return;
    }

    const db = getDb();
    const email = parsed.data.email.trim().toLowerCase();
    const code = parsed.data.inviteOrAccessCode.trim();
    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(email) = ?',
      [email]
    );
    if (existing) {
      res
        .status(409)
        .json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }

    const settings = await getAppSettingsMap(db);
    const ts = nowIso();

    const invite = await db.queryOne<{
      id: string;
      role: 'admin' | 'contributor' | 'viewer';
      email: string | null;
    }>(
      `SELECT * FROM invitations
       WHERE code = ? AND (expires_at IS NULL OR expires_at > ?) AND uses_count < max_uses`,
      [code, ts]
    );

    let assignedRole: 'admin' | 'contributor' | 'viewer' = 'contributor';
    if (invite) {
      if (invite.email && invite.email.toLowerCase() !== email) {
        res
          .status(403)
          .json({ error: 'This invitation code was issued for a different email address.' });
        return;
      }
      assignedRole = invite.role;
    } else if (settings.family_access_code && code === settings.family_access_code) {
      assignedRole = 'contributor';
    } else {
      res
        .status(403)
        .json({ error: 'That family access or invitation code was not recognized.' });
      return;
    }

    const userId = newId('user');
    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, email, display_name, password_hash, role, linked_person_id, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?)`,
        [
          userId,
          email,
          parsed.data.displayName.trim(),
          hashPassword(parsed.data.password),
          assignedRole,
          ts,
          ts,
        ]
      );

      if (invite) {
        await tx.execute(
          'UPDATE invitations SET uses_count = uses_count + 1, used_by = ? WHERE id = ?',
          [userId, invite.id]
        );
      }

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, 'register', 'user', ?, ?, ?)`,
        [
          newId('act'),
          userId,
          parsed.data.displayName.trim(),
          userId,
          `New ${assignedRole} registered.`,
          ts,
        ]
      );
    });

    const user = (await db.queryOne<UserRecord>('SELECT * FROM users WHERE id = ?', [userId]))!;
    await createSessionCookie(res, user.id);
    res.status(201).json({ user: await toPublicUserWithBranches(user) });
  })
);

const quickCodeSchema = z.object({
  displayName: z.string().min(2, 'Please enter your name.').max(100),
  accessCode: z.string().min(2, 'Please enter the family code.'),
});

authRouter.post(
  '/access-code',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = quickCodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.errors[0]?.message || 'Please check your name and code.' });
      return;
    }

    const db = getDb();
    const settings = await getAppSettingsMap(db);
    const code = parsed.data.accessCode.trim();
    const ts = nowIso();

    const invite = await db.queryOne<{
      id: string;
      role: 'admin' | 'contributor' | 'viewer';
    }>(
      `SELECT * FROM invitations
       WHERE code = ? AND (expires_at IS NULL OR expires_at > ?) AND uses_count < max_uses`,
      [code, ts]
    );

    const isFamilyCode = settings.family_access_code && code === settings.family_access_code;

    if (!invite && !isFamilyCode) {
      res.status(403).json({
        error:
          'That family code did not match. Ask your family administrator for the current code.',
      });
      return;
    }

    const role = invite ? invite.role : 'contributor';
    const userId = newId('user');
    const cleanName = parsed.data.displayName.trim();
    const placeholderEmail = `${userId}@family-guest.local`;

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, email, display_name, password_hash, role, linked_person_id, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, 1, ?, ?)`,
        [userId, placeholderEmail, cleanName, hashPassword(generateToken(16)), role, ts, ts]
      );

      if (invite) {
        await tx.execute(
          'UPDATE invitations SET uses_count = uses_count + 1, used_by = ? WHERE id = ?',
          [userId, invite.id]
        );
      }
    });

    const user = (await db.queryOne<UserRecord>('SELECT * FROM users WHERE id = ?', [userId]))!;
    await createSessionCookie(res, user.id);
    res.status(201).json({ user: await toPublicUserWithBranches(user) });
  })
);

const setupAdminSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(2).max(100),
  password: z.string().min(8),
  familyTitle: z.string().min(2).max(120).optional(),
  clearSampleData: z.boolean().optional(),
});

authRouter.post(
  '/setup-admin',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = setupAdminSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.errors[0]?.message || 'Please check all setup fields.' });
      return;
    }

    const db = getDb();
    const realAdminRow = await db.queryOne<{ cnt: number | string }>(
      "SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND id != 'user_admin_sample' AND is_active = 1"
    );

    if (Number(realAdminRow?.cnt ?? 0) > 0) {
      res.status(403).json({
        error:
          'A family administrator account is already configured. Please sign in or ask an administrator for an invite.',
      });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existingEmail = await db.queryOne<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(email) = ?',
      [email]
    );
    if (existingEmail) {
      res.status(409).json({ error: 'That email address is already registered.' });
      return;
    }

    const ts = nowIso();
    const adminId = newId('user');

    await db.transaction(async (tx) => {
      if (parsed.data.clearSampleData) {
        await tx.execScript(`
          DELETE FROM approval_history;
          DELETE FROM submission_changes;
          DELETE FROM submissions WHERE id = 'sub_sample_lucas';
          DELETE FROM family_stories WHERE is_sample = 1;
          DELETE FROM relationships WHERE is_sample = 1;
          DELETE FROM persons WHERE is_sample = 1;
          DELETE FROM family_branches WHERE is_sample = 1;
          DELETE FROM photographs WHERE is_sample = 1;
          DELETE FROM users WHERE id IN ('user_admin_sample', 'user_contrib_sample', 'user_viewer_sample');
        `);
        await tx.execute(
          `INSERT INTO app_settings (key, value, updated_at) VALUES ('sample_data_active', 'false', ?)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
          [ts]
        );
      }

      if (parsed.data.familyTitle) {
        await tx.execute(
          `INSERT INTO app_settings (key, value, updated_at) VALUES ('family_title', ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
          [parsed.data.familyTitle.trim(), ts]
        );
      }

      await tx.execute(
        `INSERT INTO users (id, email, display_name, password_hash, role, linked_person_id, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'admin', NULL, 1, ?, ?)`,
        [adminId, email, parsed.data.displayName.trim(), hashPassword(parsed.data.password), ts, ts]
      );

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, created_at)
         VALUES (?, ?, ?, 'setup_admin', 'user', ?, 'Initial family administrator configured.', ?)`,
        [newId('act'), adminId, parsed.data.displayName.trim(), adminId, ts]
      );
    });

    const user = (await db.queryOne<UserRecord>('SELECT * FROM users WHERE id = ?', [adminId]))!;
    await createSessionCookie(res, user.id);
    res.status(201).json({ user: toPublicUser(user) });
  })
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    if (req.sessionId) {
      const db = getDb();
      await db.execute('DELETE FROM sessions WHERE id = ?', [req.sessionId]);
    }
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  })
);

authRouter.get('/session-check', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
