import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { auditLogs, users } from '../db/schema.ts';
import { verifySessionToken } from './crypto.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: string;
  isVerified: boolean;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authDisplayName?: string;
  dbUser?: DbUser;
}

const ADMIN_EMAILS = new Set(
  [
    'firefoxguru01@gmail.com',
    process.env['ADMIN_EMAIL']?.toLowerCase().trim(),
  ].filter(Boolean) as string[],
);

export function isInitialAdminEmail(email: string): boolean {
  return ADMIN_EMAILS.has(email.toLowerCase().trim());
}

async function resolveBearerToken(token: string): Promise<{
  uid: string;
  email: string;
  name: string;
  userId?: number;
} | null> {
  if (token.startsWith('nwu.')) {
    const session = verifySessionToken(token);
    if (!session) return null;
    return {
      uid: session.uid,
      email: session.email,
      name: session.email.split('@')[0],
      userId: session.userId,
    };
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    return {
      uid: decoded.uid,
      email: decoded.email ?? '',
      name: (decoded.name as string | undefined) || decoded.email?.split('@')[0] || 'NWU User',
    };
  } catch {
    return null;
  }
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }

  const verified = await resolveBearerToken(token);
  if (!verified) {
    next();
    return;
  }

  req.authUid = verified.uid;
  req.authEmail = verified.email;
  req.authDisplayName = verified.name;

  try {
    const existing = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isVerified: users.isVerified,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.uid, verified.uid))
      .limit(1);

    if (existing[0] && existing[0].isActive) {
      req.dbUser = existing[0];
    }
  } catch (err) {
    console.error('optionalAuth DB lookup failed:', err);
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Empty token.' });
    return;
  }

  const verified = await resolveBearerToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
    return;
  }

  req.authUid = verified.uid;
  req.authEmail = verified.email;
  req.authDisplayName = verified.name;

  try {
    let userRow = await db
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isVerified: users.isVerified,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.uid, verified.uid))
      .limit(1);

    if (!userRow[0] && verified.email) {
      // Auto-provision Firebase authenticated users on first API call
      const initialRole = isInitialAdminEmail(verified.email) ? 'admin' : 'student';
      const inserted = await db
        .insert(users)
        .values({
          uid: verified.uid,
          email: verified.email.toLowerCase(),
          fullName: verified.name,
          role: initialRole,
          isVerified: initialRole === 'admin',
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: verified.email.toLowerCase(), updatedAt: new Date() },
        })
        .returning({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          isVerified: users.isVerified,
          isActive: users.isActive,
        });
      userRow = inserted;
    }

    if (!userRow[0]) {
      res.status(401).json({ error: 'User account record not found.' });
      return;
    }

    if (!userRow[0].isActive) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }

    req.dbUser = userRow[0];
    next();
  } catch (err) {
    console.error('requireAuth DB error:', err);
    res.status(500).json({ error: 'Authentication verification failed. Please try again.' });
  }
};

export const requireRole = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.dbUser.role)) {
      res.status(403).json({
        error: `Access denied. This action requires ${allowedRoles.join(' or ')} permissions.`,
      });
      return;
    }
    next();
  };
};

export async function writeAuditLog(params: {
  actorUserId?: number | null;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail ?? 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId ?? ''),
      details: params.details ?? {},
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
