import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type Request, type Response, type NextFunction } from 'express';
import { and, desc, eq, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  aiMatches,
  chatMessages,
  claimRequests,
  feedback,
  foundItems,
  itemImages,
  lostItems,
  notifications,
  passwordResets,
  returnedItems,
  users,
  watchlistSubscriptions,
} from './src/db/schema.ts';
import {
  CAMPUS_LOCATIONS,
  INITIAL_ADMIN_EMAIL,
  ITEM_CATEGORIES,
  ITEM_COLORS,
  ITEM_STATUSES,
  type AssistantRefItem,
  type ItemImageRecord,
  type MapLocationSummary,
} from './src/shared/constants.ts';
import {
  hashPassword,
  hashResetToken,
  optionalAuth,
  requireAdmin,
  requireAuth,
  signSessionToken,
  toPublicUser,
  verifyPassword,
  type AuthRequest,
} from './src/server/auth.ts';
import {
  analyzeItemImage,
  detectDuplicateScore,
  expandSearchTerms,
  parseSmartSearchQuery,
  runAssistantChat,
} from './src/server/ai-engine.ts';
import {
  getImagesMap,
  getUsersMap,
  hydrateClaims,
  hydrateMatches,
  notifyWatchlistSubscribers,
  runMatchingForItem,
  serializeFoundItem,
  serializeLostItem,
} from './src/server/queries.ts';
import { seedDatabaseIfEmpty } from './src/server/seed.ts';
import {
  parseDataUrlImage,
  resolveSafeUploadPath,
  saveUploadedImage,
} from './src/server/uploads.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

const HANDOVER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateHandoverCode(): string {
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += HANDOVER_ALPHABET[bytes[i]! % HANDOVER_ALPHABET.length];
  }
  return code;
}

function hashHandoverCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

function verifyHandoverCodeConstantTime(providedCode: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
  const providedHash = Buffer.from(hashHandoverCode(providedCode), 'hex');
  const expectedHash = Buffer.from(storedHash, 'hex');
  if (providedHash.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

// Guard against concurrent seed runs on cold start (lazy — never probes DB on boot)
let seedPromise: Promise<void> | null = null;
async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = seedDatabaseIfEmpty().catch((err) => {
      console.error('Lazy seed error:', err);
      seedPromise = null;
    });
  }
  await seedPromise;
}

// Serve uploaded images safely with path confinement
app.get('/api/uploads/:filename', (req: Request, res: Response) => {
  const filename = req.params['filename'] ?? '';
  const safePath = resolveSafeUploadPath(filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'Image not found.' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(safePath);
});

// Lazy seed middleware on API reads
app.use('/api', async (req: Request, _res: Response, next: NextFunction) => {
  if (req.path.startsWith('/uploads/')) {
    next();
    return;
  }
  await ensureSeeded();
  next();
});

// ---------------------------------------------------------------------------
// AUTH ROUTES
// ---------------------------------------------------------------------------

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(80),
  email: z.string().trim().email('Enter a valid email address').max(120),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
  usn: z.string().trim().min(3, 'USN is required').max(32),
  department: z.string().trim().min(2, 'Department is required').max(80),
  semester: z.string().trim().min(1, 'Semester is required').max(16),
});

app.post('/api/auth/register', async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' });
    return;
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing[0]) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }
    const isAdmin = email === INITIAL_ADMIN_EMAIL.toLowerCase();
    const inserted = await db
      .insert(users)
      .values({
        email,
        passwordHash: hashPassword(parsed.data.password),
        name: parsed.data.name,
        usn: parsed.data.usn.toUpperCase(),
        department: parsed.data.department,
        semester: parsed.data.semester,
        role: isAdmin ? 'admin' : 'student',
        profileComplete: true,
        isActive: true,
      })
      .returning();
    const user = inserted[0]!;
    const token = signSessionToken(user.id, user.role);
    res.status(201).json({ user: toPublicUser(user), token });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.' });
    return;
  }
  try {
    const email = parsed.data.email.toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    const user = rows[0];
    if (!user || !user.passwordHash) {
      res.status(401).json({
        error: 'Invalid email or password. If you registered with Google, please use Google Sign-In.',
      });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }
    if (!verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signSessionToken(user.id, user.role);
    res.json({ user: toPublicUser(user), token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({ user: req.currentUser });
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  usn: z.string().trim().min(3).max(32),
  department: z.string().trim().min(2).max(80),
  semester: z.string().trim().min(1).max(16),
});

app.patch('/api/auth/complete-profile', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile fields.' });
    return;
  }
  try {
    const updated = await db
      .update(users)
      .set({
        name: parsed.data.name,
        usn: parsed.data.usn.toUpperCase(),
        department: parsed.data.department,
        semester: parsed.data.semester,
        profileComplete: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.currentUser!.id))
      .returning();
    res.json({ user: toPublicUser(updated[0]!) });
  } catch (err) {
    console.error('Complete profile error:', err);
    res.status(500).json({ error: 'Failed to save profile details.' });
  }
});

app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
  const emailParsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!emailParsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  try {
    const email = emailParsed.data.email.toLowerCase();
    const rows = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    let resetCode: string | null = null;
    if (rows[0]) {
      resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      await db.insert(passwordResets).values({
        userId: rows[0].id,
        tokenHash: hashResetToken(resetCode),
        expiresAt: new Date(Date.now() + 1000 * 60 * 30), // 30 minutes
      });
    }
    res.json({
      message:
        'If an account exists for this email, a reset request has been recorded. Contact your campus administrator or enter your verification code if email delivery is enabled.',
      // Keep reset flow testable without exposing arbitrary user passwords; email provider not configured in sandbox
      note: rows[0]?.passwordHash === null
        ? 'Google Sign-In accounts manage passwords directly through Google.'
        : 'Password reset expires in 30 minutes.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process reset request right now.' });
  }
});

app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
  const schema = z.object({
    email: z.string().trim().email(),
    code: z.string().trim().min(6).max(32),
    newPassword: z.string().min(6).max(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid email, reset code, and new password (6+ characters).' });
    return;
  }
  try {
    const userRows = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.data.email.toLowerCase()))
      .limit(1);
    if (!userRows[0]) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }
    const tokenHash = hashResetToken(parsed.data.code.toUpperCase());
    const resetRows = await db
      .select()
      .from(passwordResets)
      .where(
        and(
          eq(passwordResets.userId, userRows[0].id),
          eq(passwordResets.tokenHash, tokenHash),
        ),
      )
      .orderBy(desc(passwordResets.createdAt))
      .limit(1);

    const record = resetRows[0];
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }
    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
      .where(eq(users.id, userRows[0].id));
    await db
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(eq(passwordResets.id, record.id));

    res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// ---------------------------------------------------------------------------
// PUBLIC OVERVIEW & STUDENT DASHBOARD
// ---------------------------------------------------------------------------

app.get('/api/overview/public', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const [
      lostCountRes,
      foundCountRes,
      matchCountRes,
      returnCountRes,
      recentFoundRows,
      feedbackRows,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(lostItems).where(ne(lostItems.status, 'archived')),
      db.select({ count: sql<number>`count(*)::int` }).from(foundItems).where(ne(foundItems.status, 'archived')),
      db.select({ count: sql<number>`count(*)::int` }).from(aiMatches),
      db.select({ count: sql<number>`count(*)::int` }).from(returnedItems),
      db.select().from(foundItems).where(ne(foundItems.status, 'archived')).orderBy(desc(foundItems.createdAt)).limit(6),
      db.select().from(feedback).orderBy(desc(feedback.createdAt)).limit(4),
    ]);

    const foundImgMap = await getImagesMap('found', recentFoundRows.map((r) => r.id));
    const userMap = await getUsersMap([
      ...recentFoundRows.map((r) => r.userId),
      ...feedbackRows.map((f) => f.userId),
    ]);

    res.json({
      stats: {
        lostCount: lostCountRes[0]?.count ?? 0,
        foundCount: foundCountRes[0]?.count ?? 0,
        matchCount: matchCountRes[0]?.count ?? 0,
        returnedCount: returnCountRes[0]?.count ?? 0,
      },
      recentFound: recentFoundRows.map((r) =>
        serializeFoundItem(r, userMap.get(r.userId), foundImgMap.get(r.id) ?? [], req.currentUser ?? null),
      ),
      testimonials: feedbackRows.map((f) => {
        const u = userMap.get(f.userId);
        return {
          id: f.id,
          rating: f.rating,
          comment: f.comment,
          authorName: u?.name ?? 'Student',
          department: u?.department ?? 'Campus Member',
          createdAt: f.createdAt.toISOString(),
        };
      }),
    });
  } catch (err) {
    console.error('Public overview error:', err);
    res.status(500).json({ error: 'Unable to load campus overview.' });
  }
});

app.get('/api/dashboard/student', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.currentUser!;
    const [
      totalLostRes,
      totalFoundRes,
      totalReturnedRes,
      recentLostRows,
      recentFoundRows,
      myLostIdsRows,
      myFoundIdsRows,
      notifRows,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(lostItems).where(ne(lostItems.status, 'archived')),
      db.select({ count: sql<number>`count(*)::int` }).from(foundItems).where(ne(foundItems.status, 'archived')),
      db.select({ count: sql<number>`count(*)::int` }).from(returnedItems),
      db.select().from(lostItems).where(ne(lostItems.status, 'archived')).orderBy(desc(lostItems.createdAt)).limit(4),
      db.select().from(foundItems).where(ne(foundItems.status, 'archived')).orderBy(desc(foundItems.createdAt)).limit(4),
      db.select({ id: lostItems.id }).from(lostItems).where(eq(lostItems.userId, user.id)),
      db.select({ id: foundItems.id }).from(foundItems).where(eq(foundItems.userId, user.id)),
      db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(6),
    ]);

    const myLostIds = myLostIdsRows.map((r) => r.id);
    const myFoundIds = myFoundIdsRows.map((r) => r.id);

    const matchCondition =
      user.role === 'admin'
        ? ne(aiMatches.status, 'dismissed')
        : myLostIds.length > 0 && myFoundIds.length > 0
          ? and(
              ne(aiMatches.status, 'dismissed'),
              or(inArray(aiMatches.lostItemId, myLostIds), inArray(aiMatches.foundItemId, myFoundIds)),
            )
          : myLostIds.length > 0
            ? and(ne(aiMatches.status, 'dismissed'), inArray(aiMatches.lostItemId, myLostIds))
            : myFoundIds.length > 0
              ? and(ne(aiMatches.status, 'dismissed'), inArray(aiMatches.foundItemId, myFoundIds))
              : null;

    const myMatchRows = matchCondition
      ? await db.select().from(aiMatches).where(matchCondition).orderBy(desc(aiMatches.score)).limit(4)
      : [];
    const allMatchesRes = await db.select({ count: sql<number>`count(*)::int` }).from(aiMatches).where(ne(aiMatches.status, 'dismissed'));

    const [lostImgMap, foundImgMap, usersMap, topMatches] = await Promise.all([
      getImagesMap('lost', recentLostRows.map((r) => r.id)),
      getImagesMap('found', recentFoundRows.map((r) => r.id)),
      getUsersMap([...recentLostRows.map((r) => r.userId), ...recentFoundRows.map((r) => r.userId)]),
      hydrateMatches(myMatchRows, user),
    ]);

    const unreadCount = notifRows.filter((n) => !n.isRead).length;

    res.json({
      stats: {
        totalLost: totalLostRes[0]?.count ?? 0,
        totalFound: totalFoundRes[0]?.count ?? 0,
        totalMatches: allMatchesRes[0]?.count ?? 0,
        returnedCount: totalReturnedRes[0]?.count ?? 0,
        myReportsCount: myLostIds.length + myFoundIds.length,
        unreadNotifications: unreadCount,
      },
      recentLost: recentLostRows.map((r) =>
        serializeLostItem(r, usersMap.get(r.userId), lostImgMap.get(r.id) ?? [], user),
      ),
      recentFound: recentFoundRows.map((r) =>
        serializeFoundItem(r, usersMap.get(r.userId), foundImgMap.get(r.id) ?? [], user),
      ),
      topMatches,
      notifications: notifRows.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Student dashboard error:', err);
    res.status(500).json({ error: 'Unable to load dashboard.' });
  }
});

// ---------------------------------------------------------------------------
// AI IMAGE RECOGNITION & DUPLICATE CHECK
// ---------------------------------------------------------------------------

app.post('/api/ai/analyze-image', requireAuth, async (req: AuthRequest, res: Response) => {
  const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
  if (!imageDataUrl) {
    res.status(400).json({ error: 'Image data is required.' });
    return;
  }
  try {
    const parsed = parseDataUrlImage(imageDataUrl);
    const analysis = await analyzeItemImage(parsed.base64, parsed.mimeType);
    res.json({ analysis });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to analyze image.';
    res.status(400).json({ error: msg });
  }
});

app.post('/api/items/check-duplicate', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    itemType: z.enum(['lost', 'found']),
    title: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(60),
    location: z.string().trim().min(2).max(60),
    color: z.string().trim().min(1).max(40),
    description: z.string().trim().max(1000).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.json({ duplicates: [] });
    return;
  }
  try {
    const rows =
      parsed.data.itemType === 'lost'
        ? await db.select().from(lostItems).where(ne(lostItems.status, 'archived')).orderBy(desc(lostItems.createdAt)).limit(40)
        : await db.select().from(foundItems).where(ne(foundItems.status, 'archived')).orderBy(desc(foundItems.createdAt)).limit(40);

    const duplicates = rows
      .map((r) => ({
        id: r.id,
        title: r.title,
        location: r.location,
        category: r.category,
        date: parsed.data.itemType === 'lost' ? (r as typeof lostItems.$inferSelect).lostDate : (r as typeof foundItems.$inferSelect).foundDate,
        similarity: detectDuplicateScore(parsed.data, r),
      }))
      .filter((d) => d.similarity >= 68)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 3);

    res.json({ duplicates });
  } catch (err) {
    console.error('Duplicate check error:', err);
    res.json({ duplicates: [] });
  }
});

// ---------------------------------------------------------------------------
// ITEMS LISTING, DETAILS, REPORTING
// ---------------------------------------------------------------------------

app.get('/api/items', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const typeFilter = typeof req.query['type'] === 'string' ? req.query['type'] : 'all';
    const category = typeof req.query['category'] === 'string' ? req.query['category'] : '';
    const location = typeof req.query['location'] === 'string' ? req.query['location'] : '';
    const status = typeof req.query['status'] === 'string' ? req.query['status'] : '';
    const search = typeof req.query['q'] === 'string' ? req.query['q'].trim().toLowerCase() : '';
    const dateFrom = typeof req.query['dateFrom'] === 'string' ? req.query['dateFrom'] : '';
    const dateTo = typeof req.query['dateTo'] === 'string' ? req.query['dateTo'] : '';
    const includeArchived = req.query['includeArchived'] === 'true' && req.currentUser?.role === 'admin';

    const fetchLost = typeFilter === 'all' || typeFilter === 'lost';
    const fetchFound = typeFilter === 'all' || typeFilter === 'found';

    const [lRows, fRows] = await Promise.all([
      fetchLost
        ? db.select().from(lostItems).orderBy(desc(lostItems.createdAt)).limit(100)
        : Promise.resolve([]),
      fetchFound
        ? db.select().from(foundItems).orderBy(desc(foundItems.createdAt)).limit(100)
        : Promise.resolve([]),
    ]);

    const [lostImgMap, foundImgMap, usersMap] = await Promise.all([
      getImagesMap('lost', lRows.map((r) => r.id)),
      getImagesMap('found', fRows.map((r) => r.id)),
      getUsersMap([...lRows.map((r) => r.userId), ...fRows.map((r) => r.userId)]),
    ]);

    const viewer = req.currentUser ?? null;
    let combined = [
      ...lRows.map((r) => serializeLostItem(r, usersMap.get(r.userId), lostImgMap.get(r.id) ?? [], viewer)),
      ...fRows.map((r) => serializeFoundItem(r, usersMap.get(r.userId), foundImgMap.get(r.id) ?? [], viewer)),
    ];

    combined = combined.filter((item) => {
      if (!includeArchived && item.status === 'archived' && status !== 'archived') return false;
      if (category && category !== 'All' && item.category !== category) return false;
      if (location && location !== 'All' && item.location !== location) return false;
      if (status && status !== 'all' && item.status !== status) return false;
      if (dateFrom && item.eventDate < dateFrom) return false;
      if (dateTo && item.eventDate > dateTo) return false;
      if (search) {
        const hay = `${item.title} ${item.description} ${item.category} ${item.color} ${item.location}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json({ items: combined });
  } catch (err) {
    console.error('List items error:', err);
    res.status(500).json({ error: 'Unable to load reports.' });
  }
});

// AI Smart Natural-Language Search
app.post('/api/items/smart-search', optionalAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    query: z.string().trim().min(1, 'Enter a search query').max(240),
    type: z.enum(['all', 'lost', 'found']).optional().default('all'),
    category: z.string().max(60).optional().default('All'),
    location: z.string().max(60).optional().default('All'),
    dateFrom: z.string().max(16).optional().default(''),
    dateTo: z.string().max(16).optional().default(''),
  });
  const parsedReq = schema.safeParse(req.body);
  if (!parsedReq.success) {
    res.status(400).json({ error: parsedReq.error.issues[0]?.message ?? 'Invalid smart search query.' });
    return;
  }

  try {
    const parsedQuery = await parseSmartSearchQuery(parsedReq.data.query);
    const effectiveType =
      parsedReq.data.type !== 'all' ? parsedReq.data.type : parsedQuery.itemType;
    const effectiveCategory =
      parsedReq.data.category && parsedReq.data.category !== 'All'
        ? parsedReq.data.category
        : parsedQuery.category;
    const effectiveLocation =
      parsedReq.data.location && parsedReq.data.location !== 'All'
        ? parsedReq.data.location
        : parsedQuery.location;
    const effectiveDateFrom = parsedReq.data.dateFrom || parsedQuery.dateFrom || '';
    const effectiveDateTo = parsedReq.data.dateTo || parsedQuery.dateTo || '';

    const fetchLost = effectiveType === 'all' || effectiveType === 'lost';
    const fetchFound = effectiveType === 'all' || effectiveType === 'found';

    const [lRows, fRows] = await Promise.all([
      fetchLost
        ? db.select().from(lostItems).where(ne(lostItems.status, 'archived')).orderBy(desc(lostItems.createdAt)).limit(150)
        : Promise.resolve([]),
      fetchFound
        ? db.select().from(foundItems).where(ne(foundItems.status, 'archived')).orderBy(desc(foundItems.createdAt)).limit(150)
        : Promise.resolve([]),
    ]);

    const [lostImgMap, foundImgMap, usersMap] = await Promise.all([
      getImagesMap('lost', lRows.map((r) => r.id)),
      getImagesMap('found', fRows.map((r) => r.id)),
      getUsersMap([...lRows.map((r) => r.userId), ...fRows.map((r) => r.userId)]),
    ]);

    const viewer = req.currentUser ?? null;
    const combined = [
      ...lRows.map((r) => serializeLostItem(r, usersMap.get(r.userId), lostImgMap.get(r.id) ?? [], viewer)),
      ...fRows.map((r) => serializeFoundItem(r, usersMap.get(r.userId), foundImgMap.get(r.id) ?? [], viewer)),
    ];

    const queryTokens = expandSearchTerms(
      [parsedReq.data.query, ...parsedQuery.keywords].join(' '),
    );
    const queryCanonicals = new Set([...queryTokens].filter((t) => t.startsWith('~')));

    const scored = combined
      .filter((item) => {
        if (effectiveDateFrom && item.eventDate < effectiveDateFrom) return false;
        if (effectiveDateTo && item.eventDate > effectiveDateTo) return false;
        if (parsedReq.data.category && parsedReq.data.category !== 'All' && item.category !== parsedReq.data.category) {
          return false;
        }
        if (parsedReq.data.location && parsedReq.data.location !== 'All' && item.location !== parsedReq.data.location) {
          return false;
        }
        return true;
      })
      .map((item) => {
        let relevance = 0;
        const itemText = `${item.title} ${item.description} ${item.category} ${item.color} ${item.location} ${(item.aiVisualTags ?? []).join(' ')}`;
        const itemTokens = expandSearchTerms(itemText);

        // Structured filter alignment
        let hardMismatch = false;
        if (effectiveCategory && item.category.toLowerCase() === effectiveCategory.toLowerCase()) {
          relevance += 40;
        } else if (effectiveCategory && parsedQuery.category && !parsedReq.data.category?.replace('All', '')) {
          // Allow close sibling categories only if text matches
          if (
            (effectiveCategory === 'Earphones' && item.category === 'Electronics') ||
            (effectiveCategory === 'Electronics' && (item.category === 'Earphones' || item.category === 'Calculators')) ||
            (effectiveCategory === 'Calculators' && item.category === 'Electronics')
          ) {
            relevance += 18;
          } else {
            hardMismatch = true;
          }
        }

        if (effectiveLocation && item.location.toLowerCase() === effectiveLocation.toLowerCase()) {
          relevance += 30;
        } else if (effectiveLocation && parsedQuery.location && (!parsedReq.data.location || parsedReq.data.location === 'All')) {
          hardMismatch = true;
        }

        if (parsedQuery.color) {
          const ic = item.color.toLowerCase();
          const qc = parsedQuery.color.toLowerCase();
          if (ic === qc) {
            relevance += 26;
          } else if (
            (qc.includes('blue') && ic.includes('blue')) ||
            (qc === 'grey' && ic === 'silver') ||
            (qc === 'silver' && ic === 'grey')
          ) {
            relevance += 16;
          } else {
            relevance -= 12;
          }
        }

        let tokenHits = 0;
        for (const t of parsedQuery.keywords) {
          const lower = t.toLowerCase();
          if (itemText.toLowerCase().includes(lower)) {
            relevance += 16;
            tokenHits++;
          } else {
            const kwTokens = expandSearchTerms(lower);
            for (const kt of kwTokens) {
              if (itemTokens.has(kt)) {
                relevance += kt.startsWith('~') ? 12 : 10;
                tokenHits++;
                break;
              }
            }
          }
        }
        for (const c of queryCanonicals) {
          if (itemTokens.has(c)) {
            relevance += 14;
            tokenHits++;
          }
        }

        // Reject clear mismatches unless keyword strongly matches
        if (hardMismatch && tokenHits === 0) return { item, relevance: 0 };
        if (hardMismatch && effectiveCategory && item.category !== effectiveCategory && relevance < 42) {
          return { item, relevance: 0 };
        }
        return { item, relevance };
      })
      .filter((entry) => entry.relevance >= 16)
      .sort((a, b) => b.relevance - a.relevance || new Date(b.item.createdAt).getTime() - new Date(a.item.createdAt).getTime());

    res.json({
      items: scored.map((s) => s.item),
      parsed: parsedQuery,
      appliedFilters: {
        type: effectiveType,
        category: effectiveCategory ?? 'All',
        location: effectiveLocation ?? 'All',
        color: parsedQuery.color,
        dateFrom: effectiveDateFrom || null,
        dateTo: effectiveDateTo || null,
      },
      method: parsedQuery.method,
    });
  } catch (err) {
    console.error('Smart search error:', err);
    res.status(500).json({ error: 'Unable to run smart search right now.' });
  }
});

// Interactive Campus Map summary counts
app.get('/api/map/locations', optionalAuth, async (_req: AuthRequest, res: Response) => {
  try {
    const [lRows, fRows] = await Promise.all([
      db.select({ location: lostItems.location }).from(lostItems).where(ne(lostItems.status, 'archived')),
      db.select({ location: foundItems.location }).from(foundItems).where(ne(foundItems.status, 'archived')),
    ]);

    const map = new Map<string, MapLocationSummary>();
    for (const loc of CAMPUS_LOCATIONS) {
      map.set(loc, { location: loc, lostCount: 0, foundCount: 0, totalCount: 0 });
    }
    for (const r of lRows) {
      const entry = map.get(r.location) ?? { location: r.location, lostCount: 0, foundCount: 0, totalCount: 0 };
      entry.lostCount++;
      entry.totalCount++;
      map.set(r.location, entry);
    }
    for (const r of fRows) {
      const entry = map.get(r.location) ?? { location: r.location, lostCount: 0, foundCount: 0, totalCount: 0 };
      entry.foundCount++;
      entry.totalCount++;
      map.set(r.location, entry);
    }

    res.json({ locations: [...map.values()] });
  } catch (err) {
    console.error('Map locations error:', err);
    res.status(500).json({ error: 'Unable to load campus map counts.' });
  }
});

app.get('/api/items/mine', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.currentUser!;
    const [lRows, fRows] = await Promise.all([
      db.select().from(lostItems).where(eq(lostItems.userId, user.id)).orderBy(desc(lostItems.createdAt)),
      db.select().from(foundItems).where(eq(foundItems.userId, user.id)).orderBy(desc(foundItems.createdAt)),
    ]);
    const [lostImgMap, foundImgMap] = await Promise.all([
      getImagesMap('lost', lRows.map((r) => r.id)),
      getImagesMap('found', fRows.map((r) => r.id)),
    ]);
    const userRowMap = await getUsersMap([user.id]);
    const items = [
      ...lRows.map((r) => serializeLostItem(r, userRowMap.get(user.id), lostImgMap.get(r.id) ?? [], user)),
      ...fRows.map((r) => serializeFoundItem(r, userRowMap.get(user.id), foundImgMap.get(r.id) ?? [], user)),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({ items });
  } catch (err) {
    console.error('My reports error:', err);
    res.status(500).json({ error: 'Unable to load your reports.' });
  }
});

app.get('/api/items/:type/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const itemType = req.params['type'];
  const id = Number(req.params['id']);
  if ((itemType !== 'lost' && itemType !== 'found') || !Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid item identifier.' });
    return;
  }
  try {
    const viewer = req.currentUser ?? null;
    if (itemType === 'lost') {
      const rows = await db.select().from(lostItems).where(eq(lostItems.id, id)).limit(1);
      const row = rows[0];
      if (!row) {
        res.status(404).json({ error: 'Report not found.' });
        return;
      }
      const [imgMap, uMap, mRows] = await Promise.all([
        getImagesMap('lost', [id]),
        getUsersMap([row.userId]),
        db.select().from(aiMatches).where(eq(aiMatches.lostItemId, id)).orderBy(desc(aiMatches.score)),
      ]);
      const matches = await hydrateMatches(mRows, viewer);
      res.json({
        item: serializeLostItem(row, uMap.get(row.userId), imgMap.get(id) ?? [], viewer),
        matches,
        claimsCount: 0,
      });
      return;
    }

    const rows = await db.select().from(foundItems).where(eq(foundItems.id, id)).limit(1);
    const row = rows[0];
    if (!row) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    const [imgMap, uMap, mRows, claimCountRes] = await Promise.all([
      getImagesMap('found', [id]),
      getUsersMap([row.userId]),
      db.select().from(aiMatches).where(eq(aiMatches.foundItemId, id)).orderBy(desc(aiMatches.score)),
      db.select({ count: sql<number>`count(*)::int` }).from(claimRequests).where(eq(claimRequests.foundItemId, id)),
    ]);
    const matches = await hydrateMatches(mRows, viewer);
    res.json({
      item: serializeFoundItem(row, uMap.get(row.userId), imgMap.get(id) ?? [], viewer),
      matches,
      claimsCount: claimCountRes[0]?.count ?? 0,
    });
  } catch (err) {
    console.error('Item detail error:', err);
    res.status(500).json({ error: 'Unable to load item details.' });
  }
});

const reportItemSchema = z.object({
  title: z.string().trim().min(3, 'Item name must be at least 3 characters').max(120),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().trim().min(10, 'Please provide a descriptive summary (10+ characters)').max(1500),
  color: z.enum(ITEM_COLORS),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid date'),
  eventTime: z.string().max(16).optional().nullable(),
  location: z.enum(CAMPUS_LOCATIONS),
  privateProofNotes: z.string().trim().max(800).optional().nullable(),
  isAnonymous: z.boolean().default(false),
  aiSuggestedCategory: z.string().max(60).optional().nullable(),
  aiVisualTags: z.array(z.string().max(40)).max(10).optional().default([]),
  imageDataUrls: z.array(z.string()).max(3).optional().default([]),
  imageAnalysis: z
    .object({
      objectLabel: z.string().optional(),
      dominantColor: z.string().optional(),
      description: z.string().optional(),
    })
    .optional(),
});

app.post('/api/lost-items', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = reportItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid lost item report.' });
    return;
  }
  try {
    const user = req.currentUser!;
    const existingRows = await db
      .select()
      .from(lostItems)
      .where(ne(lostItems.status, 'archived'))
      .orderBy(desc(lostItems.createdAt))
      .limit(30);
    const isDuplicate = existingRows.some(
      (r) => detectDuplicateScore(parsed.data, r) >= 75,
    );

    const inserted = await db
      .insert(lostItems)
      .values({
        userId: user.id,
        title: parsed.data.title,
        category: parsed.data.category,
        description: parsed.data.description,
        color: parsed.data.color,
        lostDate: parsed.data.eventDate,
        lostTime: parsed.data.eventTime || null,
        location: parsed.data.location,
        privateProofNotes: parsed.data.privateProofNotes || null,
        isAnonymous: parsed.data.isAnonymous,
        aiSuggestedCategory: parsed.data.aiSuggestedCategory || null,
        aiVisualTags: parsed.data.aiVisualTags ?? [],
        status: 'open',
        isDuplicateFlagged: isDuplicate,
      })
      .returning();
    const created = inserted[0]!;

    const savedImages: ItemImageRecord[] = [];
    for (const dataUrl of parsed.data.imageDataUrls ?? []) {
      if (!dataUrl) continue;
      const saved = saveUploadedImage(dataUrl);
      const imgRows = await db
        .insert(itemImages)
        .values({
          itemType: 'lost',
          itemId: created.id,
          imageUrl: saved.imageUrl,
          mimeType: saved.mimeType,
          aiLabel: parsed.data.imageAnalysis?.objectLabel ?? null,
          aiDominantColor: parsed.data.imageAnalysis?.dominantColor ?? null,
          aiDescription: parsed.data.imageAnalysis?.description ?? null,
        })
        .returning();
      if (imgRows[0]) {
        savedImages.push({
          ...imgRows[0],
          itemType: 'lost',
          createdAt: imgRows[0].createdAt.toISOString(),
        });
      }
    }

    // Execute AI matching automatically after submission
    const matchesCreated = await runMatchingForItem('lost', created.id, true);
    const refreshed = await db.select().from(lostItems).where(eq(lostItems.id, created.id)).limit(1);
    const userMap = await getUsersMap([user.id]);

    res.status(201).json({
      item: serializeLostItem(refreshed[0] ?? created, userMap.get(user.id), savedImages, user),
      matchesCreated,
      duplicateFlagged: isDuplicate,
    });
  } catch (err) {
    console.error('Create lost item error:', err);
    const msg = err instanceof Error && err.message.includes('image') ? err.message : 'Failed to submit lost item report.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/found-items', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = reportItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid found item report.' });
    return;
  }
  try {
    const user = req.currentUser!;
    const existingRows = await db
      .select()
      .from(foundItems)
      .where(ne(foundItems.status, 'archived'))
      .orderBy(desc(foundItems.createdAt))
      .limit(30);
    const isDuplicate = existingRows.some(
      (r) => detectDuplicateScore(parsed.data, r) >= 75,
    );

    const inserted = await db
      .insert(foundItems)
      .values({
        userId: user.id,
        title: parsed.data.title,
        category: parsed.data.category,
        description: parsed.data.description,
        color: parsed.data.color,
        foundDate: parsed.data.eventDate,
        foundTime: parsed.data.eventTime || null,
        location: parsed.data.location,
        privateNotes: parsed.data.privateProofNotes || null,
        isAnonymous: parsed.data.isAnonymous,
        aiSuggestedCategory: parsed.data.aiSuggestedCategory || null,
        aiVisualTags: parsed.data.aiVisualTags ?? [],
        status: 'open',
        isDuplicateFlagged: isDuplicate,
      })
      .returning();
    const created = inserted[0]!;

    const savedImages: ItemImageRecord[] = [];
    for (const dataUrl of parsed.data.imageDataUrls ?? []) {
      if (!dataUrl) continue;
      const saved = saveUploadedImage(dataUrl);
      const imgRows = await db
        .insert(itemImages)
        .values({
          itemType: 'found',
          itemId: created.id,
          imageUrl: saved.imageUrl,
          mimeType: saved.mimeType,
          aiLabel: parsed.data.imageAnalysis?.objectLabel ?? null,
          aiDominantColor: parsed.data.imageAnalysis?.dominantColor ?? null,
          aiDescription: parsed.data.imageAnalysis?.description ?? null,
        })
        .returning();
      if (imgRows[0]) {
        savedImages.push({
          ...imgRows[0],
          itemType: 'found',
          createdAt: imgRows[0].createdAt.toISOString(),
        });
      }
    }

    const matchesCreated = await runMatchingForItem('found', created.id, true);
    const watchlistAlerts = await notifyWatchlistSubscribers({
      id: created.id,
      userId: user.id,
      title: created.title,
      category: created.category,
      location: created.location,
      color: created.color,
    }).catch((err) => {
      console.warn('Watchlist notification warning:', err);
      return 0;
    });
    const refreshed = await db.select().from(foundItems).where(eq(foundItems.id, created.id)).limit(1);
    const userMap = await getUsersMap([user.id]);

    res.status(201).json({
      item: serializeFoundItem(refreshed[0] ?? created, userMap.get(user.id), savedImages, user),
      matchesCreated,
      watchlistAlerts,
      duplicateFlagged: isDuplicate,
    });
  } catch (err) {
    console.error('Create found item error:', err);
    const msg = err instanceof Error && err.message.includes('image') ? err.message : 'Failed to submit found item report.';
    res.status(500).json({ error: msg });
  }
});

app.patch('/api/items/:type/:id/status', requireAuth, async (req: AuthRequest, res: Response) => {
  const itemType = req.params['type'];
  const id = Number(req.params['id']);
  const statusParsed = z.object({ status: z.enum(ITEM_STATUSES) }).safeParse(req.body);
  if ((itemType !== 'lost' && itemType !== 'found') || !Number.isInteger(id) || !statusParsed.success) {
    res.status(400).json({ error: 'Invalid status update request.' });
    return;
  }
  try {
    const user = req.currentUser!;
    if (itemType === 'lost') {
      const existing = await db.select().from(lostItems).where(eq(lostItems.id, id)).limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'Lost item report not found.' });
        return;
      }
      if (existing[0].userId !== user.id && user.role !== 'admin') {
        res.status(403).json({ error: 'You do not have permission to modify this report.' });
        return;
      }
      await db.update(lostItems).set({ status: statusParsed.data.status, updatedAt: new Date() }).where(eq(lostItems.id, id));
    } else {
      const existing = await db.select().from(foundItems).where(eq(foundItems.id, id)).limit(1);
      if (!existing[0]) {
        res.status(404).json({ error: 'Found item report not found.' });
        return;
      }
      if (existing[0].userId !== user.id && user.role !== 'admin') {
        res.status(403).json({ error: 'You do not have permission to modify this report.' });
        return;
      }
      await db.update(foundItems).set({ status: statusParsed.data.status, updatedAt: new Date() }).where(eq(foundItems.id, id));
    }
    res.json({ ok: true, status: statusParsed.data.status });
  } catch (err) {
    console.error('Status update error:', err);
    res.status(500).json({ error: 'Failed to update report status.' });
  }
});

// ---------------------------------------------------------------------------
// AI MATCHES
// ---------------------------------------------------------------------------

app.get('/api/matches', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const minScore = Number(req.query['minScore'] ?? 0) || 0;
    const methodFilter = typeof req.query['method'] === 'string' ? req.query['method'] : 'all';
    const scope = typeof req.query['scope'] === 'string' ? req.query['scope'] : 'all';

    let rows = await db
      .select()
      .from(aiMatches)
      .where(ne(aiMatches.status, 'dismissed'))
      .orderBy(desc(aiMatches.score), desc(aiMatches.createdAt))
      .limit(60);

    if (methodFilter === 'gemini' || methodFilter === 'similarity_fallback') {
      rows = rows.filter((r) => r.analysisMethod === methodFilter);
    }
    if (minScore > 0) {
      rows = rows.filter((r) => r.score >= minScore);
    }

    const hydrated = await hydrateMatches(rows, req.currentUser ?? null);
    const filtered =
      scope === 'mine' && req.currentUser
        ? hydrated.filter(
            (m) =>
              m.lostItem.userId === req.currentUser!.id ||
              m.foundItem.userId === req.currentUser!.id,
          )
        : hydrated;

    res.json({ matches: filtered });
  } catch (err) {
    console.error('List matches error:', err);
    res.status(500).json({ error: 'Unable to load AI matches.' });
  }
});

app.post('/api/matches/run', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const openLost = await db
      .select({ id: lostItems.id })
      .from(lostItems)
      .where(and(ne(lostItems.status, 'returned'), ne(lostItems.status, 'archived')))
      .orderBy(desc(lostItems.createdAt))
      .limit(10);

    let totalNew = 0;
    for (const l of openLost) {
      totalNew += await runMatchingForItem('lost', l.id, true);
    }
    res.json({ newMatches: totalNew, scannedReports: openLost.length });
  } catch (err) {
    console.error('Run matching error:', err);
    res.status(500).json({ error: 'Failed to execute AI match scan.' });
  }
});

app.patch('/api/matches/:id/dismiss', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid match ID.' });
    return;
  }
  try {
    const rows = await db.select().from(aiMatches).where(eq(aiMatches.id, id)).limit(1);
    const match = rows[0];
    if (!match) {
      res.status(404).json({ error: 'Match not found.' });
      return;
    }
    const [lost, found] = await Promise.all([
      db.select({ userId: lostItems.userId }).from(lostItems).where(eq(lostItems.id, match.lostItemId)).limit(1),
      db.select({ userId: foundItems.userId }).from(foundItems).where(eq(foundItems.id, match.foundItemId)).limit(1),
    ]);
    const user = req.currentUser!;
    if (
      user.role !== 'admin' &&
      lost[0]?.userId !== user.id &&
      found[0]?.userId !== user.id
    ) {
      res.status(403).json({ error: 'Not authorized to dismiss this match.' });
      return;
    }
    await db.update(aiMatches).set({ status: 'dismissed' }).where(eq(aiMatches.id, id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Dismiss match error:', err);
    res.status(500).json({ error: 'Unable to dismiss match.' });
  }
});

// ---------------------------------------------------------------------------
// NOTIFICATIONS
// ---------------------------------------------------------------------------

app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.currentUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(80);
    res.json({
      notifications: rows.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('List notifications error:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid notification ID.' });
    return;
  }
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.currentUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark read error:', err);
    res.status(500).json({ error: 'Unable to update notification.' });
  }
});

app.patch('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.currentUser!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Read all error:', err);
    res.status(500).json({ error: 'Unable to update notifications.' });
  }
});

// ---------------------------------------------------------------------------
// WATCHLIST SUBSCRIPTIONS
// ---------------------------------------------------------------------------

app.get('/api/watchlist', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(watchlistSubscriptions)
      .where(eq(watchlistSubscriptions.userId, req.currentUser!.id))
      .orderBy(desc(watchlistSubscriptions.createdAt));
    res.json({
      subscriptions: rows.map((r) => ({
        id: r.id,
        category: r.category,
        location: r.location,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('List watchlist error:', err);
    res.status(500).json({ error: 'Unable to load watchlist subscriptions.' });
  }
});

app.post('/api/watchlist', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    category: z.enum(ITEM_CATEGORIES),
    location: z.string().trim().max(60).nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a valid category to watch.' });
    return;
  }
  const cleanLocation =
    parsed.data.location &&
    parsed.data.location !== 'All' &&
    CAMPUS_LOCATIONS.includes(parsed.data.location as (typeof CAMPUS_LOCATIONS)[number])
      ? parsed.data.location
      : null;

  try {
    const saved = await db
      .insert(watchlistSubscriptions)
      .values({
        userId: req.currentUser!.id,
        category: parsed.data.category,
        location: cleanLocation,
      })
      .onConflictDoUpdate({
        target: [watchlistSubscriptions.userId, watchlistSubscriptions.category],
        set: { location: cleanLocation },
      })
      .returning();
    const row = saved[0]!;
    res.status(201).json({
      subscription: {
        id: row.id,
        category: row.category,
        location: row.location,
        createdAt: row.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('Save watchlist error:', err);
    res.status(500).json({ error: 'Unable to save watchlist preference.' });
  }
});

app.delete('/api/watchlist/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid watchlist ID.' });
    return;
  }
  try {
    await db
      .delete(watchlistSubscriptions)
      .where(and(eq(watchlistSubscriptions.id, id), eq(watchlistSubscriptions.userId, req.currentUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete watchlist error:', err);
    res.status(500).json({ error: 'Unable to remove watchlist category.' });
  }
});

// ---------------------------------------------------------------------------
// CAMPUSFIND AI ASSISTANT CHATBOT (STRICTLY DB-GROUNDED)
// ---------------------------------------------------------------------------

app.get('/api/assistant/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.userId, req.currentUser!.id))
      .orderBy(chatMessages.createdAt, chatMessages.id)
      .limit(60);
    res.json({
      messages: rows.map((m) => ({
        id: m.id,
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
        suggestedLinks: m.suggestedLinks ?? [],
        referencedItems: m.referencedItems ?? [],
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Assistant history error:', err);
    res.status(500).json({ error: 'Unable to load conversation history.' });
  }
});

app.delete('/api/assistant/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await db.delete(chatMessages).where(eq(chatMessages.userId, req.currentUser!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Assistant clear error:', err);
    res.status(500).json({ error: 'Unable to clear conversation.' });
  }
});

app.post('/api/assistant/chat', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    message: z.string().trim().min(1, 'Enter a question for CampusFind Assistant').max(800),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid chat message.' });
    return;
  }

  try {
    const user = req.currentUser!;
    const [
      recentHistoryRows,
      allLostRows,
      allFoundRows,
      allMatchRows,
      myClaimRows,
      returnCountRes,
      pendingClaimRes,
    ] = await Promise.all([
      db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.userId, user.id))
        .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
        .limit(8),
      db
        .select({
          id: lostItems.id,
          userId: lostItems.userId,
          title: lostItems.title,
          category: lostItems.category,
          color: lostItems.color,
          location: lostItems.location,
          lostDate: lostItems.lostDate,
          description: lostItems.description,
          status: lostItems.status,
          isAnonymous: lostItems.isAnonymous,
        })
        .from(lostItems)
        .where(ne(lostItems.status, 'archived'))
        .orderBy(desc(lostItems.createdAt))
        .limit(40),
      db
        .select({
          id: foundItems.id,
          userId: foundItems.userId,
          title: foundItems.title,
          category: foundItems.category,
          color: foundItems.color,
          location: foundItems.location,
          foundDate: foundItems.foundDate,
          description: foundItems.description,
          status: foundItems.status,
          isAnonymous: foundItems.isAnonymous,
        })
        .from(foundItems)
        .where(ne(foundItems.status, 'archived'))
        .orderBy(desc(foundItems.createdAt))
        .limit(40),
      db
        .select({
          id: aiMatches.id,
          lostItemId: aiMatches.lostItemId,
          foundItemId: aiMatches.foundItemId,
          score: aiMatches.score,
          status: aiMatches.status,
        })
        .from(aiMatches)
        .where(ne(aiMatches.status, 'dismissed'))
        .orderBy(desc(aiMatches.score))
        .limit(20),
      db
        .select({
          id: claimRequests.id,
          foundItemId: claimRequests.foundItemId,
          status: claimRequests.status,
          hasHandoverCode: sql<boolean>`${claimRequests.handoverCode} is not null`,
          handoverVerifiedAt: claimRequests.handoverVerifiedAt,
        })
        .from(claimRequests)
        .where(eq(claimRequests.claimantId, user.id))
        .orderBy(desc(claimRequests.createdAt))
        .limit(10),
      db.select({ count: sql<number>`count(*)::int` }).from(returnedItems),
      user.role === 'admin'
        ? db.select({ count: sql<number>`count(*)::int` }).from(claimRequests).where(eq(claimRequests.status, 'pending'))
        : Promise.resolve([{ count: 0 }]),
    ]);

    // Build strict privacy-safe item lookup for validation (NO private proof, NO anonymous reporter info)
    const validItemMap = new Map<string, AssistantRefItem>();
    for (const l of allLostRows) {
      validItemMap.set(`lost:${l.id}`, {
        itemType: 'lost',
        id: l.id,
        title: l.title,
        location: l.location,
        status: l.status,
      });
    }
    for (const f of allFoundRows) {
      validItemMap.set(`found:${f.id}`, {
        itemType: 'found',
        id: f.id,
        title: f.title,
        location: f.location,
        status: f.status,
      });
    }

    const dbSnapshot = {
      stats: {
        lostReportsCount: allLostRows.length,
        foundReportsCount: allFoundRows.length,
        activeMatchesCount: allMatchRows.length,
        returnedItemsCount: returnCountRes[0]?.count ?? 0,
        ...(user.role === 'admin' ? { pendingClaimsToReview: pendingClaimRes[0]?.count ?? 0 } : {}),
      },
      lostItems: allLostRows.map((l) => ({
        key: `lost:${l.id}`,
        title: l.title,
        category: l.category,
        color: l.color,
        location: l.location,
        date: l.lostDate,
        status: l.status,
        summary: l.description.slice(0, 140),
        isMine: l.userId === user.id,
      })),
      foundItems: allFoundRows.map((f) => ({
        key: `found:${f.id}`,
        title: f.title,
        category: f.category,
        color: f.color,
        location: f.location,
        date: f.foundDate,
        status: f.status,
        summary: f.description.slice(0, 140),
        isMine: f.userId === user.id,
      })),
      topMatches: allMatchRows.map((m) => ({
        lostKey: `lost:${m.lostItemId}`,
        foundKey: `found:${m.foundItemId}`,
        similarityPercent: m.score,
        status: m.status,
      })),
      myClaims: myClaimRows.map((c) => ({
        claimId: c.id,
        foundKey: `found:${c.foundItemId}`,
        status: c.status,
        handoverReady: Boolean(c.hasHandoverCode && !c.handoverVerifiedAt),
        returned: Boolean(c.handoverVerifiedAt),
      })),
    };

    const userMsgRows = await db
      .insert(chatMessages)
      .values({
        userId: user.id,
        role: 'user',
        content: parsed.data.message,
        suggestedLinks: [],
        referencedItems: [],
      })
      .returning();

    const history = [...recentHistoryRows]
      .reverse()
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' as const : 'user' as const, content: m.content }));

    const result = await runAssistantChat({
      message: parsed.data.message,
      history,
      contextJson: JSON.stringify(dbSnapshot),
      userRole: user.role,
    });

    // Strict grounding check: keep ONLY referenced item keys that genuinely exist in the DB snapshot
    const verifiedItems: AssistantRefItem[] = [];
    const seenKeys = new Set<string>();
    for (const key of result.referencedItemKeys) {
      if (seenKeys.has(key)) continue;
      const foundRef = validItemMap.get(key);
      if (foundRef) {
        verifiedItems.push(foundRef);
        seenKeys.add(key);
      }
    }

    const assistantMsgRows = await db
      .insert(chatMessages)
      .values({
        userId: user.id,
        role: 'assistant',
        content: result.reply,
        suggestedLinks: result.suggestedLinks,
        referencedItems: verifiedItems,
      })
      .returning();

    res.status(201).json({
      userMessage: {
        ...userMsgRows[0]!,
        role: 'user',
        createdAt: userMsgRows[0]!.createdAt.toISOString(),
      },
      assistantMessage: {
        ...assistantMsgRows[0]!,
        role: 'assistant',
        createdAt: assistantMsgRows[0]!.createdAt.toISOString(),
      },
      method: result.method,
    });
  } catch (err) {
    console.error('Assistant chat error:', err);
    res.status(500).json({ error: 'Unable to send message to CampusFind Assistant.' });
  }
});

// ---------------------------------------------------------------------------
// CLAIMS & RETURNS
// ---------------------------------------------------------------------------

app.get('/api/claims', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.currentUser!;
    let rows: (typeof claimRequests.$inferSelect)[];
    if (user.role === 'admin') {
      rows = await db.select().from(claimRequests).orderBy(desc(claimRequests.createdAt));
    } else {
      const myFoundRows = await db
        .select({ id: foundItems.id })
        .from(foundItems)
        .where(eq(foundItems.userId, user.id));
      const myFoundIds = myFoundRows.map((f) => f.id);
      rows =
        myFoundIds.length > 0
          ? await db
              .select()
              .from(claimRequests)
              .where(
                or(
                  eq(claimRequests.claimantId, user.id),
                  inArray(claimRequests.foundItemId, myFoundIds),
                ),
              )
              .orderBy(desc(claimRequests.createdAt))
          : await db
              .select()
              .from(claimRequests)
              .where(eq(claimRequests.claimantId, user.id))
              .orderBy(desc(claimRequests.createdAt));
    }

    const hydrated = await hydrateClaims(rows, user);
    res.json({ claims: hydrated });
  } catch (err) {
    console.error('List claims error:', err);
    res.status(500).json({ error: 'Unable to load claim requests.' });
  }
});

const createClaimSchema = z.object({
  foundItemId: z.number().int().positive(),
  lostItemId: z.number().int().positive().nullable().optional(),
  proofDetails: z.string().trim().min(10, 'Provide specific identifying proof (10+ characters)').max(1200),
  verificationAnswers: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(240),
        answer: z.string().trim().min(1).max(500),
      }),
    )
    .max(5)
    .optional()
    .default([]),
  additionalNotes: z.string().trim().max(600).nullable().optional(),
});

app.post('/api/claims', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = createClaimSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid claim request.' });
    return;
  }
  try {
    const user = req.currentUser!;
    const foundRows = await db
      .select()
      .from(foundItems)
      .where(eq(foundItems.id, parsed.data.foundItemId))
      .limit(1);
    const found = foundRows[0];
    if (!found) {
      res.status(404).json({ error: 'Found item report not found.' });
      return;
    }
    if (found.status === 'returned') {
      res.status(400).json({ error: 'This item has already been returned to its verified owner.' });
      return;
    }

    const existingPending = await db
      .select({ id: claimRequests.id })
      .from(claimRequests)
      .where(
        and(
          eq(claimRequests.foundItemId, found.id),
          eq(claimRequests.claimantId, user.id),
          eq(claimRequests.status, 'pending'),
        ),
      )
      .limit(1);
    if (existingPending[0]) {
      res.status(409).json({ error: 'You already have a pending claim for this item.' });
      return;
    }

    const inserted = await db
      .insert(claimRequests)
      .values({
        foundItemId: found.id,
        lostItemId: parsed.data.lostItemId ?? null,
        claimantId: user.id,
        proofDetails: parsed.data.proofDetails,
        verificationAnswers: parsed.data.verificationAnswers ?? [],
        additionalNotes: parsed.data.additionalNotes ?? null,
        status: 'pending',
      })
      .returning();
    const claim = inserted[0]!;

    await db
      .update(foundItems)
      .set({ status: 'claim_pending', updatedAt: new Date() })
      .where(eq(foundItems.id, found.id));

    if (parsed.data.lostItemId) {
      await db
        .update(aiMatches)
        .set({ status: 'claimed' })
        .where(
          and(
            eq(aiMatches.foundItemId, found.id),
            eq(aiMatches.lostItemId, parsed.data.lostItemId),
          ),
        );
    }

    // Notify finder and all admins
    const admins = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, 'admin'));
    const notifyIds = new Set<number>([found.userId, ...admins.map((a) => a.id)]);
    notifyIds.delete(user.id);

    const notifPayloads = [...notifyIds].map((recipientId) => ({
      userId: recipientId,
      type: 'claim_submitted',
      title: `New Claim for "${found.title}"`,
      message: `${user.name} submitted ownership proof awaiting review.`,
      eventKey: `claim_submitted:${claim.id}:${recipientId}`,
      relatedItemType: 'found',
      relatedItemId: found.id,
      relatedClaimId: claim.id,
    }));
    notifPayloads.push({
      userId: user.id,
      type: 'claim_submitted',
      title: 'Claim Request Submitted',
      message: `Your proof of ownership for "${found.title}" has been sent for verification.`,
      eventKey: `claim_submitted:${claim.id}:${user.id}`,
      relatedItemType: 'found',
      relatedItemId: found.id,
      relatedClaimId: claim.id,
    });
    await db
      .insert(notifications)
      .values(notifPayloads)
      .onConflictDoNothing({ target: notifications.eventKey });

    const hydrated = await hydrateClaims([claim], user);
    res.status(201).json({ claim: hydrated[0] });
  } catch (err) {
    console.error('Create claim error:', err);
    res.status(500).json({ error: 'Unable to submit claim request.' });
  }
});

const reviewClaimSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewNotes: z.string().trim().max(600).optional().default(''),
  markReturned: z.boolean().optional().default(true),
  handoverLocation: z.string().trim().max(120).optional().default('Campus Security Desk'),
});

app.patch('/api/claims/:id/review', requireAuth, async (req: AuthRequest, res: Response) => {
  const claimId = Number(req.params['id']);
  const parsed = reviewClaimSchema.safeParse(req.body);
  if (!Number.isInteger(claimId) || !parsed.success) {
    res.status(400).json({ error: 'Invalid claim review request.' });
    return;
  }
  try {
    const user = req.currentUser!;
    const rows = await db
      .select()
      .from(claimRequests)
      .where(eq(claimRequests.id, claimId))
      .limit(1);
    const claim = rows[0];
    if (!claim) {
      res.status(404).json({ error: 'Claim request not found.' });
      return;
    }

    const foundRows = await db
      .select()
      .from(foundItems)
      .where(eq(foundItems.id, claim.foundItemId))
      .limit(1);
    const found = foundRows[0];
    if (!found) {
      res.status(404).json({ error: 'Associated found item not found.' });
      return;
    }

    // Only Admin or the original Finder may review claims
    if (user.role !== 'admin' && found.userId !== user.id) {
      res.status(403).json({ error: 'Only an administrator or the item finder can review this claim.' });
      return;
    }

    const updatedRows = await db
      .update(claimRequests)
      .set({
        status: parsed.data.decision,
        adminReviewerId: user.id,
        reviewNotes: parsed.data.reviewNotes || null,
        reviewedAt: new Date(),
      })
      .where(eq(claimRequests.id, claimId))
      .returning();

    if (parsed.data.decision === 'approved') {
      // Strict one-time handover code enforcement: approval generates a CSPRNG code
      // and keeps the item in pickup-ready state until verified in person.
      const handoverCode = generateHandoverCode();
      const handoverExpiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14); // 14 days

      const approvedRows = await db
        .update(claimRequests)
        .set({
          status: 'approved',
          adminReviewerId: user.id,
          reviewNotes: parsed.data.reviewNotes || null,
          handoverCode,
          handoverCodeHash: hashHandoverCode(handoverCode),
          handoverExpiresAt,
          handoverVerifiedAt: null,
          reviewedAt: new Date(),
        })
        .where(eq(claimRequests.id, claimId))
        .returning();

      await db
        .update(foundItems)
        .set({ status: 'claim_pending', updatedAt: new Date() })
        .where(eq(foundItems.id, found.id));

      if (claim.lostItemId) {
        await db
          .update(aiMatches)
          .set({ status: 'claimed' })
          .where(
            and(
              eq(aiMatches.foundItemId, found.id),
              eq(aiMatches.lostItemId, claim.lostItemId),
            ),
          );
      }

      await db
        .insert(notifications)
        .values({
          userId: claim.claimantId,
          type: 'claim_approved',
          title: `Claim Approved — Handover Code: ${handoverCode}`,
          message: `Present one-time code ${handoverCode} at ${parsed.data.handoverLocation} to collect "${found.title}". Valid for 14 days.`,
          eventKey: `claim_decision:${claim.id}:approved:${claim.claimantId}`,
          relatedItemType: 'found',
          relatedItemId: found.id,
          relatedClaimId: claim.id,
        })
        .onConflictDoNothing({ target: notifications.eventKey });

      const hydrated = await hydrateClaims(approvedRows, user);
      res.json({ claim: hydrated[0] });
      return;
    }

    await db
      .update(claimRequests)
      .set({
        handoverCode: null,
        handoverCodeHash: null,
        handoverExpiresAt: null,
      })
      .where(eq(claimRequests.id, claimId));

    await db
      .update(foundItems)
      .set({ status: 'open', updatedAt: new Date() })
      .where(eq(foundItems.id, found.id));

    await db
      .insert(notifications)
      .values({
        userId: claim.claimantId,
        type: 'claim_rejected',
        title: `Claim Not Approved: ${found.title}`,
        message: parsed.data.reviewNotes
          ? `Reviewer note: ${parsed.data.reviewNotes}`
          : 'Ownership details did not sufficiently match the item.',
        eventKey: `claim_decision:${claim.id}:rejected:${claim.claimantId}`,
        relatedItemType: 'found',
        relatedItemId: found.id,
        relatedClaimId: claim.id,
      })
      .onConflictDoNothing({ target: notifications.eventKey });

    const hydrated = await hydrateClaims(updatedRows, user);
    res.json({ claim: hydrated[0] });
  } catch (err) {
    console.error('Review claim error:', err);
    res.status(500).json({ error: 'Unable to update claim decision.' });
  }
});

// Strict One-Time Handover Code Verification to finalize item return
const verifyHandoverSchema = z.object({
  code: z.string().trim().min(4, 'Enter the 6-character handover code').max(16),
  handoverLocation: z.string().trim().min(2).max(120).optional().default('Campus Security Desk'),
  handoverNotes: z.string().trim().max(500).optional().default(''),
});

app.post('/api/claims/:id/verify-handover', requireAuth, async (req: AuthRequest, res: Response) => {
  const claimId = Number(req.params['id']);
  const parsed = verifyHandoverSchema.safeParse(req.body);
  if (!Number.isInteger(claimId) || !parsed.success) {
    res.status(400).json({ error: parsed.error?.issues[0]?.message ?? 'Invalid handover verification request.' });
    return;
  }

  try {
    const user = req.currentUser!;
    const rows = await db
      .select()
      .from(claimRequests)
      .where(eq(claimRequests.id, claimId))
      .limit(1);
    const claim = rows[0];
    if (!claim) {
      res.status(404).json({ error: 'Claim request not found.' });
      return;
    }

    const foundRows = await db
      .select()
      .from(foundItems)
      .where(eq(foundItems.id, claim.foundItemId))
      .limit(1);
    const found = foundRows[0];
    if (!found) {
      res.status(404).json({ error: 'Associated found item not found.' });
      return;
    }

    if (user.role !== 'admin' && found.userId !== user.id) {
      res.status(403).json({ error: 'Only an administrator or the original finder can verify a handover code.' });
      return;
    }
    if (claim.status !== 'approved') {
      res.status(400).json({ error: 'Only approved claims can be verified for handover.' });
      return;
    }
    if (claim.handoverVerifiedAt) {
      res.status(400).json({ error: 'This one-time handover code has already been used.' });
      return;
    }
    if (claim.handoverExpiresAt && claim.handoverExpiresAt < new Date()) {
      res.status(400).json({ error: 'This handover code has expired. Re-approve the claim to issue a new code.' });
      return;
    }
    if (!verifyHandoverCodeConstantTime(parsed.data.code, claim.handoverCodeHash)) {
      res.status(400).json({ error: 'Incorrect verification code. Confirm the 6-character code with the claimant.' });
      return;
    }

    const now = new Date();
    const updatedClaimRows = await db
      .update(claimRequests)
      .set({
        handoverCode: null,
        handoverCodeHash: null,
        handoverVerifiedAt: now,
      })
      .where(eq(claimRequests.id, claim.id))
      .returning();

    await db
      .update(foundItems)
      .set({ status: 'returned', updatedAt: now })
      .where(eq(foundItems.id, found.id));

    if (claim.lostItemId) {
      await db
        .update(lostItems)
        .set({ status: 'returned', updatedAt: now })
        .where(eq(lostItems.id, claim.lostItemId));
      await db
        .update(aiMatches)
        .set({ status: 'verified' })
        .where(
          and(
            eq(aiMatches.foundItemId, found.id),
            eq(aiMatches.lostItemId, claim.lostItemId),
          ),
        );
    }

    await db.insert(returnedItems).values({
      foundItemId: found.id,
      lostItemId: claim.lostItemId,
      claimRequestId: claim.id,
      ownerId: claim.claimantId,
      finderId: found.userId,
      verifiedByAdminId: user.id,
      handoverLocation: parsed.data.handoverLocation || 'Campus Security Desk',
      handoverNotes: parsed.data.handoverNotes || 'One-time handover verification code confirmed.',
    });

    const returnNotifs = [
      {
        userId: claim.claimantId,
        type: 'item_returned',
        title: `Return Finalized: ${found.title}`,
        message: `Handover verified at ${parsed.data.handoverLocation}. Thank you for using CampusFind!`,
        eventKey: `item_returned:${claim.id}:${claim.claimantId}`,
        relatedItemType: 'found',
        relatedItemId: found.id,
        relatedClaimId: claim.id,
      },
    ];
    if (found.userId !== claim.claimantId) {
      returnNotifs.push({
        userId: found.userId,
        type: 'item_returned',
        title: `Item Returned to Owner: ${found.title}`,
        message: `Your found report was successfully handed over and verified via one-time code.`,
        eventKey: `item_returned:${claim.id}:${found.userId}`,
        relatedItemType: 'found',
        relatedItemId: found.id,
        relatedClaimId: claim.id,
      });
    }
    await db
      .insert(notifications)
      .values(returnNotifs)
      .onConflictDoNothing({ target: notifications.eventKey });

    const hydrated = await hydrateClaims(updatedClaimRows, user);
    res.json({ claim: hydrated[0], verifiedAt: now.toISOString() });
  } catch (err) {
    console.error('Verify handover error:', err);
    res.status(500).json({ error: 'Unable to verify handover code.' });
  }
});

app.get('/api/returns', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select()
      .from(returnedItems)
      .orderBy(desc(returnedItems.returnedAt))
      .limit(50);

    const foundIds = [...new Set(rows.map((r) => r.foundItemId))];
    const fRows = foundIds.length
      ? await db.select().from(foundItems).where(inArray(foundItems.id, foundIds))
      : [];
    const fMap = new Map(fRows.map((f) => [f.id, f]));
    const userIds = rows.flatMap((r) =>
      [r.ownerId, r.finderId, r.verifiedByAdminId].filter((v): v is number => v !== null),
    );
    const uMap = await getUsersMap(userIds);

    res.json({
      returns: rows.map((r) => {
        const f = fMap.get(r.foundItemId);
        return {
          id: r.id,
          foundItemId: r.foundItemId,
          lostItemId: r.lostItemId,
          claimRequestId: r.claimRequestId,
          ownerName: r.ownerId ? (uMap.get(r.ownerId)?.name ?? 'Student') : 'Verified Owner',
          finderName: r.finderId ? (uMap.get(r.finderId)?.name ?? 'Finder') : 'Campus Desk',
          verifiedByName: r.verifiedByAdminId ? (uMap.get(r.verifiedByAdminId)?.name ?? 'Admin') : 'Admin',
          itemTitle: f?.title ?? 'Returned Item',
          itemCategory: f?.category ?? 'Others',
          handoverLocation: r.handoverLocation,
          handoverNotes: r.handoverNotes,
          returnedAt: r.returnedAt.toISOString(),
        };
      }),
    });
  } catch (err) {
    console.error('List returns error:', err);
    res.status(500).json({ error: 'Unable to load return history.' });
  }
});

// ---------------------------------------------------------------------------
// FEEDBACK
// ---------------------------------------------------------------------------

app.get('/api/feedback', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rows =
      req.currentUser!.role === 'admin'
        ? await db.select().from(feedback).orderBy(desc(feedback.createdAt)).limit(60)
        : await db.select().from(feedback).where(eq(feedback.userId, req.currentUser!.id)).orderBy(desc(feedback.createdAt));
    const uMap = await getUsersMap(rows.map((r) => r.userId));
    res.json({
      feedback: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: uMap.get(r.userId)?.name ?? 'Student',
        returnedItemId: r.returnedItemId,
        rating: r.rating,
        comment: r.comment,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('List feedback error:', err);
    res.status(500).json({ error: 'Unable to load feedback.' });
  }
});

app.post('/api/feedback', requireAuth, async (req: AuthRequest, res: Response) => {
  const schema = z.object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(5, 'Please share a brief comment').max(800),
    returnedItemId: z.number().int().positive().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid feedback.' });
    return;
  }
  try {
    const inserted = await db
      .insert(feedback)
      .values({
        userId: req.currentUser!.id,
        returnedItemId: parsed.data.returnedItemId ?? null,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
      })
      .returning();
    res.status(201).json({
      feedback: {
        ...inserted[0]!,
        userName: req.currentUser!.name,
        createdAt: inserted[0]!.createdAt.toISOString(),
      },
    });
  } catch (err) {
    console.error('Create feedback error:', err);
    res.status(500).json({ error: 'Unable to submit feedback.' });
  }
});

// ---------------------------------------------------------------------------
// ADMIN CONSOLE
// ---------------------------------------------------------------------------

app.get('/api/admin/overview', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const [
      studentCountRes,
      lostCountRes,
      foundCountRes,
      matchCountRes,
      pendingClaimsRes,
      returnedCountRes,
      allClaimsRows,
      recentLostRows,
      recentFoundRows,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(users).where(eq(users.role, 'student')),
      db.select({ count: sql<number>`count(*)::int` }).from(lostItems),
      db.select({ count: sql<number>`count(*)::int` }).from(foundItems),
      db.select({ count: sql<number>`count(*)::int` }).from(aiMatches),
      db.select({ count: sql<number>`count(*)::int` }).from(claimRequests).where(eq(claimRequests.status, 'pending')),
      db.select({ count: sql<number>`count(*)::int` }).from(returnedItems),
      db.select().from(claimRequests).orderBy(desc(claimRequests.createdAt)).limit(30),
      db.select().from(lostItems).orderBy(desc(lostItems.createdAt)).limit(25),
      db.select().from(foundItems).orderBy(desc(foundItems.createdAt)).limit(25),
    ]);

    const [claims, lostImgMap, foundImgMap, usersMap] = await Promise.all([
      hydrateClaims(allClaimsRows, req.currentUser!),
      getImagesMap('lost', recentLostRows.map((r) => r.id)),
      getImagesMap('found', recentFoundRows.map((r) => r.id)),
      getUsersMap([...recentLostRows.map((r) => r.userId), ...recentFoundRows.map((r) => r.userId)]),
    ]);

    const allReports = [
      ...recentLostRows.map((r) => serializeLostItem(r, usersMap.get(r.userId), lostImgMap.get(r.id) ?? [], req.currentUser!)),
      ...recentFoundRows.map((r) => serializeFoundItem(r, usersMap.get(r.userId), foundImgMap.get(r.id) ?? [], req.currentUser!)),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({
      stats: {
        totalStudents: studentCountRes[0]?.count ?? 0,
        totalLost: lostCountRes[0]?.count ?? 0,
        totalFound: foundCountRes[0]?.count ?? 0,
        totalMatches: matchCountRes[0]?.count ?? 0,
        pendingClaims: pendingClaimsRes[0]?.count ?? 0,
        returnedItems: returnedCountRes[0]?.count ?? 0,
      },
      claims,
      reports: allReports,
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Unable to load admin dashboard.' });
  }
});

app.get('/api/admin/users', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(users).orderBy(desc(users.createdAt));
    res.json({
      users: rows.map((u) => ({
        ...toPublicUser(u),
        createdAt: u.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('List users error:', err);
    res.status(500).json({ error: 'Unable to load users.' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params['id']);
  const schema = z.object({
    role: z.enum(['student', 'admin']).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || !parsed.success) {
    res.status(400).json({ error: 'Invalid user update request.' });
    return;
  }
  if (id === req.currentUser!.id && parsed.data.isActive === false) {
    res.status(400).json({ error: 'You cannot deactivate your own administrator account.' });
    return;
  }
  try {
    const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (parsed.data.role !== undefined) patch.role = parsed.data.role;
    if (parsed.data.isActive !== undefined) patch.isActive = parsed.data.isActive;
    const updated = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, id))
      .returning();
    if (!updated[0]) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: { ...toPublicUser(updated[0]), createdAt: updated[0].createdAt.toISOString() } });
  } catch (err) {
    console.error('Update user error:', err);
    res.status(500).json({ error: 'Unable to update user account.' });
  }
});

app.delete('/api/admin/items/:type/:id', requireAuth, requireAdmin, async (req: AuthRequest, res: Response) => {
  const itemType = req.params['type'];
  const id = Number(req.params['id']);
  if ((itemType !== 'lost' && itemType !== 'found') || !Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid report identifier.' });
    return;
  }
  try {
    await db
      .delete(itemImages)
      .where(and(eq(itemImages.itemType, itemType), eq(itemImages.itemId, id)));
    if (itemType === 'lost') {
      await db.delete(lostItems).where(eq(lostItems.id, id));
    } else {
      await db.delete(foundItems).where(eq(foundItems.id, id));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete report error:', err);
    res.status(500).json({ error: 'Unable to remove report.' });
  }
});

app.post('/api/admin/archive-expired', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 45);
    const cutoffStr = cutoff.toISOString().slice(0, 10);

    const archivedLost = await db
      .update(lostItems)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(and(lt(lostItems.lostDate, cutoffStr), eq(lostItems.status, 'open')))
      .returning({ id: lostItems.id });

    const archivedFound = await db
      .update(foundItems)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(and(lt(foundItems.foundDate, cutoffStr), eq(foundItems.status, 'open')))
      .returning({ id: foundItems.id });

    res.json({
      archivedCount: archivedLost.length + archivedFound.length,
    });
  } catch (err) {
    console.error('Archive expired error:', err);
    res.status(500).json({ error: 'Unable to archive expired reports.' });
  }
});

app.get('/api/admin/analytics', requireAuth, requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const [allLost, allFound, allMatches, allReturns, studentCountRes, pendingClaimsRes] = await Promise.all([
      db.select().from(lostItems),
      db.select().from(foundItems),
      db.select().from(aiMatches),
      db.select().from(returnedItems),
      db.select({ count: sql<number>`count(*)::int` }).from(users).where(eq(users.role, 'student')),
      db.select({ count: sql<number>`count(*)::int` }).from(claimRequests).where(eq(claimRequests.status, 'pending')),
    ]);

    const categoryMap = new Map<string, { category: string; lost: number; found: number }>();
    for (const c of ITEM_CATEGORIES) {
      categoryMap.set(c, { category: c, lost: 0, found: 0 });
    }
    for (const l of allLost) {
      const entry = categoryMap.get(l.category) ?? { category: l.category, lost: 0, found: 0 };
      entry.lost++;
      categoryMap.set(l.category, entry);
    }
    for (const f of allFound) {
      const entry = categoryMap.get(f.category) ?? { category: f.category, lost: 0, found: 0 };
      entry.found++;
      categoryMap.set(f.category, entry);
    }

    const locationMap = new Map<string, { location: string; lost: number; found: number; total: number }>();
    for (const loc of CAMPUS_LOCATIONS) {
      locationMap.set(loc, { location: loc, lost: 0, found: 0, total: 0 });
    }
    for (const l of allLost) {
      const e = locationMap.get(l.location) ?? { location: l.location, lost: 0, found: 0, total: 0 };
      e.lost++;
      e.total++;
      locationMap.set(l.location, e);
    }
    for (const f of allFound) {
      const e = locationMap.get(f.location) ?? { location: f.location, lost: 0, found: 0, total: 0 };
      e.found++;
      e.total++;
      locationMap.set(f.location, e);
    }

    // Group recent 11 days activity trend
    const trendMap = new Map<string, { date: string; lost: number; found: number; returned: number }>();
    for (let i = 10; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      trendMap.set(key, {
        date: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        lost: 0,
        found: 0,
        returned: 0,
      });
    }
    for (const l of allLost) {
      const bucket = trendMap.get(l.lostDate);
      if (bucket) bucket.lost++;
    }
    for (const f of allFound) {
      const bucket = trendMap.get(f.foundDate);
      if (bucket) bucket.found++;
    }
    for (const r of allReturns) {
      const bucket = trendMap.get(r.returnedAt.toISOString().slice(0, 10));
      if (bucket) bucket.returned++;
    }

    // Last 6 months monthly statistics backed by actual DB dates
    const monthlyMap = new Map<string, { month: string; lost: number; found: number; returned: number }>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap.set(key, {
        month: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        lost: 0,
        found: 0,
        returned: 0,
      });
    }
    for (const l of allLost) {
      const key = (l.lostDate || l.createdAt.toISOString()).slice(0, 7);
      const bucket = monthlyMap.get(key);
      if (bucket) bucket.lost++;
    }
    for (const f of allFound) {
      const key = (f.foundDate || f.createdAt.toISOString()).slice(0, 7);
      const bucket = monthlyMap.get(key);
      if (bucket) bucket.found++;
    }
    for (const r of allReturns) {
      const key = r.returnedAt.toISOString().slice(0, 7);
      const bucket = monthlyMap.get(key);
      if (bucket) bucket.returned++;
    }

    const avgScore =
      allMatches.length > 0
        ? Math.round(allMatches.reduce((sum, m) => sum + m.score, 0) / allMatches.length)
        : 0;
    const recoveryRate =
      allLost.length > 0
        ? Math.round((allReturns.length / allLost.length) * 100)
        : 0;

    const byCategory = [...categoryMap.values()].filter((c) => c.lost > 0 || c.found > 0);
    const topLostCategories = [...byCategory].sort((a, b) => b.lost - a.lost || b.found - a.found);

    res.json({
      summary: {
        totalStudents: studentCountRes[0]?.count ?? 0,
        pendingClaims: pendingClaimsRes[0]?.count ?? 0,
        totalLost: allLost.length,
        totalFound: allFound.length,
        totalMatches: allMatches.length,
        totalReturns: allReturns.length,
        averageMatchScore: avgScore,
        recoveryRate,
        geminiMatches: allMatches.filter((m) => m.analysisMethod === 'gemini').length,
        fallbackMatches: allMatches.filter((m) => m.analysisMethod === 'similarity_fallback').length,
      },
      byCategory,
      topLostCategories,
      byLocation: [...locationMap.values()].filter((l) => l.total > 0).sort((a, b) => b.total - a.total),
      trend: [...trendMap.values()],
      monthly: [...monthlyMap.values()],
    });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ error: 'Unable to load analytics.' });
  }
});

// Unknown API routes return clean JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer(): Promise<void> {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusFind server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
