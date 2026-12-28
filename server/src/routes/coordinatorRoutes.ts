import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { canUserAccessBranch, requireRole } from '../middleware/auth.js';
import { generateToken, hashToken, newId, nowIso } from '../utils/security.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const coordinatorRouter = Router();

coordinatorRouter.use(requireRole('admin', 'coordinator'));

coordinatorRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const user = req.user!;
    const isAdmin = user.role === 'admin';

    const coordinatedBranchIds = isAdmin
      ? null
      : (user.branchMemberships || [])
          .filter((m) => m.role === 'coordinator' && m.branchStatus === 'active')
          .map((m) => m.branchId);

    if (coordinatedBranchIds && coordinatedBranchIds.length === 0) {
      res.json({
        branches: [],
        households: [],
        submissions: [],
        invitations: [],
        recentActivity: [],
      });
      return;
    }

    const [allBranches, allHouseholds, allSubmissions, allInvites, allActivity, allCounts] =
      await Promise.all([
        db.query<Record<string, unknown>>('SELECT * FROM family_branches ORDER BY name ASC'),
        db.query<Record<string, unknown>>('SELECT * FROM households ORDER BY name ASC'),
        db.query<Record<string, unknown>>(
          `SELECT s.*, p.full_name as target_person_name, b.name as branch_name
           FROM submissions s
           LEFT JOIN persons p ON p.id = s.target_person_id
           LEFT JOIN family_branches b ON b.id = s.branch_id
           ORDER BY s.created_at DESC`
        ),
        db.query<Record<string, unknown>>(
          `SELECT id, email, label, role, branch_id, household_id, can_invite,
                  expires_at, max_uses, uses_count, revoked_at, accepted_at, created_at
           FROM invitations
           ORDER BY created_at DESC LIMIT 50`
        ),
        db.query<Record<string, unknown>>(
          'SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 40'
        ),
        db.query<{ branch_id: string | null; cnt: number | string }>(
          'SELECT branch_id, COUNT(*) as cnt FROM persons GROUP BY branch_id'
        ),
      ]);

    const branchCountMap = new Map(allCounts.map((c) => [c.branch_id, Number(c.cnt)]));
    const allowedSet = coordinatedBranchIds ? new Set(coordinatedBranchIds) : null;

    const branches = allBranches
      .filter((b) => !allowedSet || allowedSet.has(String(b.id)))
      .map((b) => ({
        ...b,
        memberCount: branchCountMap.get(String(b.id)) || 0,
      }));

    const households = allHouseholds.filter(
      (h) => !allowedSet || (h.branch_id && allowedSet.has(String(h.branch_id)))
    );

    const submissions = allSubmissions.filter(
      (s) =>
        (!allowedSet && true) ||
        (s.branch_id && allowedSet?.has(String(s.branch_id))) ||
        s.submitted_by_user_id === user.id
    );

    const invitations = allInvites.filter(
      (i) => !allowedSet || (i.branch_id && allowedSet.has(String(i.branch_id)))
    );

    const recentActivity = allActivity.filter(
      (a) => !allowedSet || (a.branch_id && allowedSet.has(String(a.branch_id)))
    );

    res.json({
      branches,
      households,
      submissions,
      invitations,
      recentActivity,
    });
  })
);

const householdSchema = z.object({
  branchId: z.string().min(1),
  name: z.string().min(2).max(120),
  description: z.string().max(400).nullable().optional(),
  leadPersonId: z.string().nullable().optional(),
});

coordinatorRouter.post(
  '/households',
  asyncHandler(async (req, res) => {
    const parsed = householdSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide a branch and household name.' });
      return;
    }

    if (!canUserAccessBranch(req.user!, parsed.data.branchId, 'coordinator')) {
      res.status(403).json({
        error: 'You can only create households inside branches you coordinate.',
      });
      return;
    }

    const db = getDb();
    const branch = await db.queryOne<{ id: string; family_id: string | null }>(
      'SELECT id, family_id FROM family_branches WHERE id = ?',
      [parsed.data.branchId]
    );
    if (!branch) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }

    const id = newId('hh');
    const ts = nowIso();
    await db.execute(
      `INSERT INTO households (id, family_id, branch_id, name, description, lead_person_id, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [
        id,
        branch.family_id || 'family_default',
        branch.id,
        parsed.data.name.trim(),
        parsed.data.description || null,
        parsed.data.leadPersonId || null,
        req.user!.id,
        ts,
        ts,
      ]
    );

    res.status(201).json({ id });
  })
);

const inviteCreateSchema = z.object({
  branchId: z.string().min(1),
  householdId: z.string().nullable().optional(),
  role: z.enum(['contributor', 'viewer']).default('contributor'),
  email: z.string().email().nullable().optional().or(z.literal('')),
  label: z.string().max(120).nullable().optional(),
  expiresInDays: z.coerce.number().int().min(1).max(365).default(30),
  maxUses: z.coerce.number().int().min(1).max(25).default(1),
});

coordinatorRouter.post(
  '/invitations',
  asyncHandler(async (req, res) => {
    const parsed = inviteCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please check the invitation details.' });
      return;
    }

    const user = req.user!;
    const membership = (user.branchMemberships || []).find(
      (m) => m.branchId === parsed.data.branchId && m.branchStatus === 'active'
    );
    const allowed =
      user.role === 'admin' ||
      Boolean(membership && membership.role === 'coordinator' && membership.canInvite);

    if (!allowed) {
      res.status(403).json({
        error: 'You do not have permission to create invitations for this branch.',
      });
      return;
    }

    const db = getDb();
    const branch = await db.queryOne<{ id: string; family_id: string | null }>(
      'SELECT id, family_id FROM family_branches WHERE id = ?',
      [parsed.data.branchId]
    );
    if (!branch) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }

    const rawToken = generateToken(24);
    const tokenHash = hashToken(rawToken);
    const id = newId('inv');
    const ts = nowIso();
    const expiresAt = new Date(
      Date.now() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000
    ).toISOString();

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO invitations (
          id, code, token_hash, email, label, role, family_id, branch_id, household_id,
          can_invite, created_by, used_by, expires_at, max_uses, uses_count,
          revoked_at, revoked_by, accepted_at, note, created_at
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, ?, 0, NULL, NULL, NULL, ?, ?)`,
        [
          id,
          tokenHash,
          parsed.data.email ? parsed.data.email.trim().toLowerCase() : null,
          parsed.data.label?.trim() || null,
          parsed.data.role,
          branch.family_id || 'family_default',
          branch.id,
          parsed.data.householdId || null,
          user.id,
          expiresAt,
          parsed.data.maxUses,
          parsed.data.label?.trim() || null,
          ts,
        ]
      );

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'create_invitation', 'invitation', ?, ?, ?, ?, ?)`,
        [
          newId('act'),
          user.id,
          user.displayName,
          id,
          `Created ${parsed.data.role} branch invitation${parsed.data.label ? ` (${parsed.data.label})` : ''}.`,
          branch.family_id || 'family_default',
          branch.id,
          ts,
        ]
      );
    });

    res.status(201).json({
      id,
      invitePath: `/invite/${rawToken}`,
      role: parsed.data.role,
      branchId: branch.id,
      expiresAt,
      maxUses: parsed.data.maxUses,
    });
  })
);

coordinatorRouter.post(
  '/invitations/:id/revoke',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const inv = await db.queryOne<{ id: string; branch_id: string | null; family_id: string | null }>(
      'SELECT id, branch_id, family_id FROM invitations WHERE id = ?',
      [req.params.id]
    );
    if (!inv) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }

    const user = req.user!;
    const allowed =
      user.role === 'admin' ||
      (inv.branch_id && canUserAccessBranch(user, inv.branch_id, 'coordinator'));

    if (!allowed) {
      res.status(403).json({ error: 'You cannot revoke invitations for another branch.' });
      return;
    }

    const ts = nowIso();
    await db.transaction(async (tx) => {
      await tx.execute('UPDATE invitations SET revoked_at = ?, revoked_by = ? WHERE id = ?', [
        ts,
        user.id,
        inv.id,
      ]);

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'revoke_invitation', 'invitation', ?, 'Revoked branch invitation link.', ?, ?, ?)`,
        [
          newId('act'),
          user.id,
          user.displayName,
          inv.id,
          inv.family_id || 'family_default',
          inv.branch_id || null,
          ts,
        ]
      );
    });

    res.json({ ok: true });
  })
);
