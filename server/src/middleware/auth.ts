import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/database.js';
import type { BranchMembershipDTO, PublicUser, UserRecord, UserRole } from '../types/domain.js';
import { hashToken, nowIso } from '../utils/security.js';

export const SESSION_COOKIE_NAME = 'rb_session';

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser | null;
      sessionId?: string | null;
    }
  }
}

export async function loadUserBranchMemberships(userId: string): Promise<BranchMembershipDTO[]> {
  const db = getDb();
  const rows = await db.query<{
    id: string;
    user_id: string;
    family_id: string;
    branch_id: string;
    branch_name: string;
    branch_color: string;
    branch_status: 'active' | 'archived' | 'disabled' | null;
    household_id: string | null;
    household_name: string | null;
    role: 'coordinator' | 'contributor' | 'viewer';
    can_invite: number;
  }>(
    `SELECT bm.id, bm.user_id, bm.family_id, bm.branch_id,
            b.name as branch_name, b.color as branch_color, b.status as branch_status,
            bm.household_id, h.name as household_name, bm.role, bm.can_invite
     FROM branch_memberships bm
     JOIN family_branches b ON b.id = bm.branch_id
     LEFT JOIN households h ON h.id = bm.household_id
     WHERE bm.user_id = ?
     ORDER BY b.name ASC`,
    [userId]
  );

  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    familyId: r.family_id,
    branchId: r.branch_id,
    branchName: r.branch_name,
    branchColor: r.branch_color,
    branchStatus: r.branch_status || 'active',
    householdId: r.household_id,
    householdName: r.household_name,
    role: r.role,
    canInvite: Boolean(r.can_invite),
  }));
}

export function canUserAccessBranch(
  user: PublicUser,
  branchId: string | null | undefined,
  requiredRole?: 'coordinator' | 'contributor'
): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'viewer') return false;

  const memberships = user.branchMemberships || [];
  if (memberships.length === 0) {
    // Legacy/general contributors without branch-scoped membership can contribute generally,
    // unless a coordinator-only action is requested.
    return requiredRole !== 'coordinator';
  }

  if (!branchId) {
    return requiredRole !== 'coordinator';
  }

  const match = memberships.find((m) => m.branchId === branchId && m.branchStatus === 'active');
  if (!match) return false;
  if (requiredRole === 'coordinator') {
    return match.role === 'coordinator';
  }
  return match.role === 'coordinator' || match.role === 'contributor';
}

export async function attachUser(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      req.user = null;
      req.sessionId = null;
      return next();
    }

    const tokenHash = hashToken(rawToken);
    const db = getDb();
    const row = await db.queryOne<
      Omit<UserRecord, 'password_hash' | 'updated_at'> & { expires_at: string }
    >(
      `SELECT u.id, u.email, u.display_name, u.role, u.family_id, u.linked_person_id, u.is_active, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ? AND u.is_active = 1`,
      [tokenHash, nowIso()]
    );

    if (!row) {
      req.user = null;
      req.sessionId = null;
      return next();
    }

    const branchMemberships = await loadUserBranchMemberships(row.id);

    req.sessionId = tokenHash;
    req.user = {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      familyId: row.family_id || 'family_default',
      linkedPersonId: row.linked_person_id,
      branchMemberships,
      isActive: Boolean(row.is_active),
      createdAt: row.created_at,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      error: 'Please sign in to continue.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: 'Please sign in to continue.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: 'You do not have permission to perform this action.',
        code: 'FORBIDDEN',
      });
      return;
    }
    next();
  };
}
