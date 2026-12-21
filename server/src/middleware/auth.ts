import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/database.js';
import type { PublicUser, UserRecord, UserRole } from '../types/domain.js';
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
      `SELECT u.id, u.email, u.display_name, u.role, u.linked_person_id, u.is_active, u.created_at, s.expires_at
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

    req.sessionId = tokenHash;
    req.user = {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      linkedPersonId: row.linked_person_id,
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
