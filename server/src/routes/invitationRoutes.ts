import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { createSessionCookie } from './authRoutes.js';
import { loadUserBranchMemberships } from '../middleware/auth.js';
import type { UserRecord, UserRole } from '../types/domain.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hashPassword, hashToken, newId, nowIso } from '../utils/security.js';

export const invitationRouter = Router();

interface InvitationRow {
  id: string;
  code: string | null;
  token_hash: string | null;
  email: string | null;
  label: string | null;
  role: UserRole;
  family_id: string;
  branch_id: string | null;
  household_id: string | null;
  can_invite: number;
  expires_at: string | null;
  max_uses: number;
  uses_count: number;
  revoked_at: string | null;
  note: string | null;
}

async function resolveValidInvitation(tokenOrCode: string): Promise<{
  invite: InvitationRow | null;
  invalidReason?: string;
}> {
  const db = getDb();
  const trimmed = tokenOrCode.trim();
  if (!trimmed) {
    return { invite: null, invalidReason: 'Invitation link is missing a token.' };
  }

  const tokenHash = hashToken(trimmed);
  const invite = await db.queryOne<InvitationRow>(
    `SELECT * FROM invitations WHERE token_hash = ? OR code = ?`,
    [tokenHash, trimmed]
  );

  if (!invite) {
    return { invite: null, invalidReason: 'This invitation link was not recognized.' };
  }
  if (invite.revoked_at) {
    return {
      invite: null,
      invalidReason: 'This invitation has been revoked by the family administrator.',
    };
  }
  if (invite.expires_at && invite.expires_at <= nowIso()) {
    return { invite: null, invalidReason: 'This invitation link has expired.' };
  }
  if (invite.uses_count >= invite.max_uses) {
    return {
      invite: null,
      invalidReason: 'This invitation link has already been used.',
    };
  }

  return { invite };
}

invitationRouter.get(
  '/preview/:token',
  asyncHandler(async (req, res) => {
    const token = String(req.params.token || '');
    const { invite, invalidReason } = await resolveValidInvitation(token);
    if (!invite) {
      res.status(404).json({ valid: false, error: invalidReason });
      return;
    }

    const db = getDb();
    const [family, branch, household] = await Promise.all([
      db.queryOne<{ id: string; name: string; description: string | null }>(
        'SELECT id, name, description FROM families WHERE id = ?',
        [invite.family_id || 'family_default']
      ),
      invite.branch_id
        ? db.queryOne<{
            id: string;
            name: string;
            description: string | null;
            color: string;
            status: string;
          }>('SELECT id, name, description, color, status FROM family_branches WHERE id = ?', [
            invite.branch_id,
          ])
        : Promise.resolve(undefined),
      invite.household_id
        ? db.queryOne<{ id: string; name: string; description: string | null }>(
            'SELECT id, name, description FROM households WHERE id = ?',
            [invite.household_id]
          )
        : Promise.resolve(undefined),
    ]);

    if (branch && branch.status !== 'active') {
      res.status(410).json({
        valid: false,
        error: 'This family branch is currently archived or disabled.',
      });
      return;
    }

    res.json({
      valid: true,
      invitation: {
        id: invite.id,
        label: invite.label || invite.note || null,
        role: invite.role,
        canInvite: Boolean(invite.can_invite),
        emailLocked: invite.email,
        expiresAt: invite.expires_at,
        family: family || {
          id: 'family_default',
          name: 'Our Family Archive',
          description: null,
        },
        branch: branch || null,
        household: household || null,
      },
    });
  })
);

const acceptInviteSchema = z.object({
  token: z.string().min(4),
  displayName: z.string().min(2, 'Please enter your full name.').max(100).optional(),
  email: z.string().email('Please enter a valid email address.').optional(),
  password: z
    .string()
    .min(8, 'Please choose a password with at least 8 characters.')
    .optional(),
});

invitationRouter.post(
  '/accept',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = acceptInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.errors[0]?.message || 'Please check your invitation details.' });
      return;
    }

    const { invite, invalidReason } = await resolveValidInvitation(parsed.data.token);
    if (!invite) {
      res.status(400).json({ error: invalidReason || 'Invalid invitation link.' });
      return;
    }

    const db = getDb();
    const ts = nowIso();

    if (req.user) {
      if (invite.email && invite.email.toLowerCase() !== req.user.email.toLowerCase()) {
        res.status(403).json({
          error: `This invitation was issued for ${invite.email}. Please sign out and register with that email.`,
        });
        return;
      }

      const roleRank: Record<UserRole, number> = {
        viewer: 1,
        contributor: 2,
        coordinator: 3,
        admin: 4,
      };
      const nextGlobalRole =
        roleRank[invite.role] > roleRank[req.user.role] ? invite.role : req.user.role;

      await db.transaction(async (tx) => {
        await tx.execute(
          'UPDATE users SET role = ?, family_id = ?, updated_at = ? WHERE id = ?',
          [nextGlobalRole, invite.family_id || 'family_default', ts, req.user!.id]
        );

        if (invite.branch_id) {
          const branchRole: 'coordinator' | 'contributor' | 'viewer' =
            invite.role === 'admin' ? 'coordinator' : invite.role;
          await tx.execute(
            `INSERT INTO branch_memberships (
              id, user_id, family_id, branch_id, household_id, role, can_invite, assigned_by, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (user_id, branch_id) DO UPDATE SET
              household_id = COALESCE(EXCLUDED.household_id, branch_memberships.household_id),
              role = EXCLUDED.role,
              can_invite = CASE WHEN EXCLUDED.can_invite = 1 THEN 1 ELSE branch_memberships.can_invite END,
              updated_at = EXCLUDED.updated_at`,
            [
              newId('bm'),
              req.user!.id,
              invite.family_id || 'family_default',
              invite.branch_id,
              invite.household_id || null,
              branchRole,
              invite.can_invite ? 1 : 0,
              req.user!.id,
              ts,
              ts,
            ]
          );
        }

        await tx.execute(
          `UPDATE invitations SET uses_count = uses_count + 1, used_by = ?, accepted_at = ? WHERE id = ?`,
          [req.user!.id, ts, invite.id]
        );

        await tx.execute(
          `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
           VALUES (?, ?, ?, 'accept_invitation', 'invitation', ?, ?, ?, ?, ?)`,
          [
            newId('act'),
            req.user!.id,
            req.user!.displayName,
            invite.id,
            `${req.user!.displayName} accepted a ${invite.role} invitation.`,
            invite.family_id || 'family_default',
            invite.branch_id || null,
            ts,
          ]
        );
      });

      const branchMemberships = await loadUserBranchMemberships(req.user.id);
      res.json({
        user: {
          ...req.user,
          role: nextGlobalRole,
          familyId: invite.family_id || 'family_default',
          branchMemberships,
        },
        branchId: invite.branch_id,
        householdId: invite.household_id,
      });
      return;
    }

    // Creating a new user account via invitation link
    if (!parsed.data.displayName || !parsed.data.email || !parsed.data.password) {
      res.status(400).json({
        error: 'Please enter your name, email address, and a password (at least 8 characters).',
      });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (invite.email && invite.email.toLowerCase() !== email) {
      res.status(403).json({
        error: `This invitation was created specifically for ${invite.email}.`,
      });
      return;
    }

    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM users WHERE LOWER(email) = ?',
      [email]
    );
    if (existing) {
      res.status(409).json({
        error: 'An account with this email already exists. Please sign in first to accept this invitation.',
      });
      return;
    }

    const userId = newId('user');
    const displayName = parsed.data.displayName.trim();

    await db.transaction(async (tx) => {
      await tx.execute(
        `INSERT INTO users (id, email, display_name, password_hash, role, family_id, linked_person_id, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 1, ?, ?)`,
        [
          userId,
          email,
          displayName,
          hashPassword(parsed.data.password!),
          invite.role,
          invite.family_id || 'family_default',
          ts,
          ts,
        ]
      );

      if (invite.branch_id) {
        const branchRole: 'coordinator' | 'contributor' | 'viewer' =
          invite.role === 'admin' ? 'coordinator' : invite.role;
        await tx.execute(
          `INSERT INTO branch_memberships (
            id, user_id, family_id, branch_id, household_id, role, can_invite, assigned_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId('bm'),
            userId,
            invite.family_id || 'family_default',
            invite.branch_id,
            invite.household_id || null,
            branchRole,
            invite.can_invite ? 1 : 0,
            userId,
            ts,
            ts,
          ]
        );
      }

      await tx.execute(
        `UPDATE invitations SET uses_count = uses_count + 1, used_by = ?, accepted_at = ? WHERE id = ?`,
        [userId, ts, invite.id]
      );

      await tx.execute(
        `INSERT INTO activity_logs (id, actor_user_id, actor_name, action_type, entity_type, entity_id, summary, family_id, branch_id, created_at)
         VALUES (?, ?, ?, 'accept_invitation', 'invitation', ?, ?, ?, ?, ?)`,
        [
          newId('act'),
          userId,
          displayName,
          invite.id,
          `${displayName} joined via ${invite.role} invitation.`,
          invite.family_id || 'family_default',
          invite.branch_id || null,
          ts,
        ]
      );
    });

    const userRow = (await db.queryOne<UserRecord>('SELECT * FROM users WHERE id = ?', [userId]))!;
    const branchMemberships = await loadUserBranchMemberships(userId);
    await createSessionCookie(res, userId);

    res.status(201).json({
      user: {
        id: userRow.id,
        email: userRow.email,
        displayName: userRow.display_name,
        role: userRow.role,
        familyId: userRow.family_id || 'family_default',
        linkedPersonId: userRow.linked_person_id,
        branchMemberships,
        isActive: Boolean(userRow.is_active),
        createdAt: userRow.created_at,
      },
      branchId: invite.branch_id,
      householdId: invite.household_id,
    });
  })
);
