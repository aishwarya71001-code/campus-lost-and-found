import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { INITIAL_ADMIN_EMAIL } from '../shared/constants.ts';

// Ephemeral fallback secret kept strictly in process memory if SESSION_SECRET is unset
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env['SESSION_SECRET'];
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: 'student' | 'admin';
  usn: string | null;
  department: string | null;
  semester: string | null;
  isActive: boolean;
  profileComplete: boolean;
  createdAt: Date;
}

export interface AuthRequest extends Request {
  currentUser?: SessionUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signSessionToken(userId: number, role: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
    }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `cf.${payload}.${sig}`;
}

export function verifySessionToken(token: string): { sub: number; role: string } | null {
  if (!token.startsWith('cf.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: unknown;
      role?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.sub !== 'number' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return { sub: parsed.sub, role: parsed.role };
  } catch {
    return null;
  }
}

export function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function toPublicUser(row: typeof users.$inferSelect): SessionUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === 'admin' ? 'admin' : 'student',
    usn: row.usn,
    department: row.department,
    semester: row.semester,
    isActive: row.isActive,
    profileComplete: row.profileComplete,
    createdAt: row.createdAt,
  };
}

export async function resolveUserFromToken(token: string): Promise<SessionUser | null> {
  // 1. Check custom CampusFind HMAC session token (email/password logins)
  if (token.startsWith('cf.')) {
    const verified = verifySessionToken(token);
    if (!verified) return null;
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, verified.sub))
      .limit(1);
    const user = rows[0];
    if (!user || !user.isActive) return null;
    return toPublicUser(user);
  }

  // 2. Otherwise verify Firebase ID token (Google Sign-In)
  const decoded = await adminAuth.verifyIdToken(token);
  const email = (decoded.email ?? '').trim().toLowerCase();
  if (!email) return null;

  const isAdminEmail = email === INITIAL_ADMIN_EMAIL.toLowerCase();
  const displayName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    email.split('@')[0] ||
    'Campus User';

  // Link existing email/password account or upsert new Firebase user atomically
  const existingByEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingByEmail[0]) {
    const current = existingByEmail[0];
    if (!current.isActive) return null;
    const updatedRows = await db
      .update(users)
      .set({
        uid: decoded.uid,
        role: isAdminEmail ? 'admin' : current.role,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();
    return toPublicUser(updatedRows[0] ?? current);
  }

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      email,
      name: displayName,
      role: isAdminEmail ? 'admin' : 'student',
      profileComplete: isAdminEmail,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        updatedAt: new Date(),
      },
    })
    .returning();

  const row = inserted[0];
  if (!row || !row.isActive) return null;
  return toPublicUser(row);
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }
  try {
    const user = await resolveUserFromToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
      return;
    }
    req.currentUser = user;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Authentication failed. Please sign in again.' });
  }
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) {
      try {
        const user = await resolveUserFromToken(token);
        if (user) req.currentUser = user;
      } catch {
        // Public routes continue gracefully if optional token is stale
      }
    }
  }
  next();
}

export function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.currentUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.currentUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator permission required for this action.' });
    return;
  }
  next();
}
