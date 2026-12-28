import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiMatches,
  claimRequests,
  foundItems,
  itemImages,
  lostItems,
  notifications,
  users,
  watchlistSubscriptions,
} from '../db/schema.ts';
import type {
  AiMatchRecord,
  CampusItem,
  ClaimRequestRecord,
  ItemImageRecord,
  ItemStatus,
} from '../shared/constants.ts';
import type { SessionUser } from './auth.ts';
import {
  computeSimilarityFallback,
  scoreMatchPair,
  type MatchableItemInput,
} from './ai-engine.ts';

export async function getImagesMap(
  itemType: 'lost' | 'found',
  ids: number[],
): Promise<Map<number, ItemImageRecord[]>> {
  const map = new Map<number, ItemImageRecord[]>();
  if (ids.length === 0) return map;
  const rows = await db
    .select()
    .from(itemImages)
    .where(and(eq(itemImages.itemType, itemType), inArray(itemImages.itemId, ids)))
    .orderBy(itemImages.id);
  for (const r of rows) {
    const list = map.get(r.itemId) ?? [];
    list.push({
      id: r.id,
      itemType: r.itemType === 'lost' ? 'lost' : 'found',
      itemId: r.itemId,
      imageUrl: r.imageUrl,
      mimeType: r.mimeType,
      aiLabel: r.aiLabel,
      aiDominantColor: r.aiDominantColor,
      aiDescription: r.aiDescription,
      createdAt: r.createdAt.toISOString(),
    });
    map.set(r.itemId, list);
  }
  return map;
}

export async function getUsersMap(
  userIds: number[],
): Promise<Map<number, typeof users.$inferSelect>> {
  const map = new Map<number, typeof users.$inferSelect>();
  const unique = [...new Set(userIds.filter((id) => Number.isFinite(id)))];
  if (unique.length === 0) return map;
  const rows = await db.select().from(users).where(inArray(users.id, unique));
  for (const r of rows) map.set(r.id, r);
  return map;
}

export function serializeLostItem(
  row: typeof lostItems.$inferSelect,
  reporter: typeof users.$inferSelect | undefined,
  images: ItemImageRecord[],
  viewer: SessionUser | null | undefined,
): CampusItem {
  const isOwner = viewer?.id === row.userId;
  const isAdmin = viewer?.role === 'admin';
  const hideIdentity = row.isAnonymous && !isOwner && !isAdmin;

  return {
    id: row.id,
    itemType: 'lost',
    userId: hideIdentity ? 0 : row.userId,
    reporterName: hideIdentity ? 'Anonymous Student' : (reporter?.name ?? 'Student'),
    reporterDepartment: hideIdentity ? null : (reporter?.department ?? null),
    reporterUsn: isOwner || isAdmin ? (reporter?.usn ?? null) : null,
    title: row.title,
    category: row.category,
    description: row.description,
    color: row.color,
    eventDate: row.lostDate,
    eventTime: row.lostTime,
    location: row.location,
    privateProofNotes: isOwner || isAdmin ? row.privateProofNotes : undefined,
    isAnonymous: row.isAnonymous,
    aiSuggestedCategory: row.aiSuggestedCategory,
    aiVisualTags: row.aiVisualTags ?? [],
    status: row.status as ItemStatus,
    isDuplicateFlagged: row.isDuplicateFlagged,
    images,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeFoundItem(
  row: typeof foundItems.$inferSelect,
  reporter: typeof users.$inferSelect | undefined,
  images: ItemImageRecord[],
  viewer: SessionUser | null | undefined,
): CampusItem {
  const isOwner = viewer?.id === row.userId;
  const isAdmin = viewer?.role === 'admin';
  const hideIdentity = row.isAnonymous && !isOwner && !isAdmin;

  return {
    id: row.id,
    itemType: 'found',
    userId: hideIdentity ? 0 : row.userId,
    reporterName: hideIdentity ? 'Anonymous Finder' : (reporter?.name ?? 'Student'),
    reporterDepartment: hideIdentity ? null : (reporter?.department ?? null),
    reporterUsn: isOwner || isAdmin ? (reporter?.usn ?? null) : null,
    title: row.title,
    category: row.category,
    description: row.description,
    color: row.color,
    eventDate: row.foundDate,
    eventTime: row.foundTime,
    location: row.location,
    privateProofNotes: isOwner || isAdmin ? row.privateNotes : undefined,
    isAnonymous: row.isAnonymous,
    aiSuggestedCategory: row.aiSuggestedCategory,
    aiVisualTags: row.aiVisualTags ?? [],
    status: row.status as ItemStatus,
    isDuplicateFlagged: row.isDuplicateFlagged,
    images,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function hydrateMatches(
  matchRows: (typeof aiMatches.$inferSelect)[],
  viewer: SessionUser | null | undefined,
): Promise<AiMatchRecord[]> {
  if (matchRows.length === 0) return [];
  const lostIds = [...new Set(matchRows.map((m) => m.lostItemId))];
  const foundIds = [...new Set(matchRows.map((m) => m.foundItemId))];

  const [lostRows, foundRows, lostImgMap, foundImgMap] = await Promise.all([
    db.select().from(lostItems).where(inArray(lostItems.id, lostIds)),
    db.select().from(foundItems).where(inArray(foundItems.id, foundIds)),
    getImagesMap('lost', lostIds),
    getImagesMap('found', foundIds),
  ]);

  const userIds = [
    ...lostRows.map((l) => l.userId),
    ...foundRows.map((f) => f.userId),
  ];
  const usersMap = await getUsersMap(userIds);
  const lostMap = new Map(lostRows.map((l) => [l.id, l]));
  const foundMap = new Map(foundRows.map((f) => [f.id, f]));

  const output: AiMatchRecord[] = [];
  for (const m of matchRows) {
    const lost = lostMap.get(m.lostItemId);
    const found = foundMap.get(m.foundItemId);
    if (!lost || !found) continue;
    output.push({
      id: m.id,
      lostItemId: m.lostItemId,
      foundItemId: m.foundItemId,
      score: m.score,
      textScore: m.textScore,
      categoryScore: m.categoryScore,
      colorScore: m.colorScore,
      imageScore: m.imageScore,
      locationScore: m.locationScore,
      timeScore: m.timeScore,
      reasons: m.reasonsJson ?? [],
      analysisMethod: m.analysisMethod === 'gemini' ? 'gemini' : 'similarity_fallback',
      status: m.status as AiMatchRecord['status'],
      createdAt: m.createdAt.toISOString(),
      lostItem: serializeLostItem(lost, usersMap.get(lost.userId), lostImgMap.get(lost.id) ?? [], viewer),
      foundItem: serializeFoundItem(found, usersMap.get(found.userId), foundImgMap.get(found.id) ?? [], viewer),
    });
  }
  return output;
}

export async function hydrateClaims(
  rows: (typeof claimRequests.$inferSelect)[],
  viewer: SessionUser,
): Promise<ClaimRequestRecord[]> {
  if (rows.length === 0) return [];
  const foundIds = [...new Set(rows.map((r) => r.foundItemId))];
  const lostIds = [...new Set(rows.map((r) => r.lostItemId).filter((v): v is number => v !== null))];
  const claimantIds = rows.map((r) => r.claimantId);
  const reviewerIds = rows.map((r) => r.adminReviewerId).filter((v): v is number => v !== null);

  const [foundRows, lostRows, foundImgMap, lostImgMap] = await Promise.all([
    db.select().from(foundItems).where(inArray(foundItems.id, foundIds)),
    lostIds.length > 0 ? db.select().from(lostItems).where(inArray(lostItems.id, lostIds)) : Promise.resolve([]),
    getImagesMap('found', foundIds),
    lostIds.length > 0 ? getImagesMap('lost', lostIds) : Promise.resolve(new Map<number, ItemImageRecord[]>()),
  ]);

  const usersMap = await getUsersMap([
    ...claimantIds,
    ...reviewerIds,
    ...foundRows.map((f) => f.userId),
    ...lostRows.map((l) => l.userId),
  ]);
  const foundMap = new Map(foundRows.map((f) => [f.id, f]));
  const lostMap = new Map(lostRows.map((l) => [l.id, l]));

  const output: ClaimRequestRecord[] = [];
  for (const r of rows) {
    const found = foundMap.get(r.foundItemId);
    if (!found) continue;
    const lost = r.lostItemId ? lostMap.get(r.lostItemId) ?? null : null;
    const claimant = usersMap.get(r.claimantId);
    const reviewer = r.adminReviewerId ? usersMap.get(r.adminReviewerId) : undefined;
    const canSeeProof =
      viewer.role === 'admin' || viewer.id === r.claimantId || viewer.id === found.userId;
    const canSeeHandoverCode =
      viewer.role === 'admin' || viewer.id === r.claimantId;

    output.push({
      id: r.id,
      foundItemId: r.foundItemId,
      lostItemId: r.lostItemId,
      claimantId: r.claimantId,
      claimantName: claimant?.name ?? 'Student',
      claimantEmail: viewer.role === 'admin' || viewer.id === r.claimantId ? (claimant?.email ?? '') : '',
      claimantUsn: viewer.role === 'admin' || viewer.id === r.claimantId ? (claimant?.usn ?? null) : null,
      claimantDepartment: claimant?.department ?? null,
      proofDetails: canSeeProof ? r.proofDetails : 'Proof details hidden for privacy.',
      verificationAnswers: canSeeProof ? (r.verificationAnswers ?? []) : [],
      additionalNotes: canSeeProof ? r.additionalNotes : null,
      status: r.status as ClaimRequestRecord['status'],
      adminReviewerId: r.adminReviewerId,
      reviewerName: reviewer?.name ?? null,
      reviewNotes: r.reviewNotes,
      handoverCode: canSeeHandoverCode ? (r.handoverCode ?? null) : null,
      handoverExpiresAt: r.handoverExpiresAt ? r.handoverExpiresAt.toISOString() : null,
      handoverVerifiedAt: r.handoverVerifiedAt ? r.handoverVerifiedAt.toISOString() : null,
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      foundItem: serializeFoundItem(found, usersMap.get(found.userId), foundImgMap.get(found.id) ?? [], viewer),
      lostItem: lost
        ? serializeLostItem(lost, usersMap.get(lost.userId), lostImgMap.get(lost.id) ?? [], viewer)
        : null,
    });
  }
  return output;
}

export async function runMatchingForItem(
  itemType: 'lost' | 'found',
  itemId: number,
  useGemini = true,
): Promise<number> {
  const MIN_MATCH_SCORE = 52;
  let newMatchCount = 0;

  if (itemType === 'lost') {
    const lostRows = await db.select().from(lostItems).where(eq(lostItems.id, itemId)).limit(1);
    const lost = lostRows[0];
    if (!lost || lost.status === 'returned' || lost.status === 'archived') return 0;

    const candidates = await db
      .select()
      .from(foundItems)
      .where(and(ne(foundItems.status, 'returned'), ne(foundItems.status, 'archived')))
      .orderBy(desc(foundItems.createdAt))
      .limit(30);

    if (candidates.length === 0) return 0;
    const [lostImgMap, foundImgMap] = await Promise.all([
      getImagesMap('lost', [lost.id]),
      getImagesMap('found', candidates.map((c) => c.id)),
    ]);

    const lostInput: MatchableItemInput = {
      id: lost.id,
      title: lost.title,
      category: lost.category,
      description: lost.description,
      color: lost.color,
      eventDate: lost.lostDate,
      eventTime: lost.lostTime,
      location: lost.location,
      aiVisualTags: lost.aiVisualTags ?? [],
      primaryImageUrl: lostImgMap.get(lost.id)?.[0]?.imageUrl ?? null,
      primaryImageLabel: lostImgMap.get(lost.id)?.[0]?.aiLabel ?? null,
    };

    // Pre-rank using local semantic similarity so Gemini inspects the top promising candidates
    const ranked = candidates
      .map((c) => {
        const foundInput: MatchableItemInput = {
          id: c.id,
          title: c.title,
          category: c.category,
          description: c.description,
          color: c.color,
          eventDate: c.foundDate,
          eventTime: c.foundTime,
          location: c.location,
          aiVisualTags: c.aiVisualTags ?? [],
          primaryImageUrl: foundImgMap.get(c.id)?.[0]?.imageUrl ?? null,
          primaryImageLabel: foundImgMap.get(c.id)?.[0]?.aiLabel ?? null,
        };
        return { c, foundInput, pre: computeSimilarityFallback(lostInput, foundInput) };
      })
      .sort((a, b) => b.pre.score - a.pre.score)
      .slice(0, 5);

    for (const candidate of ranked) {
      if (candidate.pre.score < 38) continue;
      const scored = useGemini
        ? await scoreMatchPair(lostInput, candidate.foundInput)
        : candidate.pre;
      if (scored.score < MIN_MATCH_SCORE) continue;

      const existing = await db
        .select({ id: aiMatches.id })
        .from(aiMatches)
        .where(
          and(
            eq(aiMatches.lostItemId, lost.id),
            eq(aiMatches.foundItemId, candidate.c.id),
          ),
        )
        .limit(1);

      const saved = await db
        .insert(aiMatches)
        .values({
          lostItemId: lost.id,
          foundItemId: candidate.c.id,
          score: scored.score,
          textScore: scored.textScore,
          categoryScore: scored.categoryScore,
          colorScore: scored.colorScore,
          imageScore: scored.imageScore,
          locationScore: scored.locationScore,
          timeScore: scored.timeScore,
          reasonsJson: scored.reasons,
          analysisMethod: scored.analysisMethod,
          status: 'suggested',
        })
        .onConflictDoUpdate({
          target: [aiMatches.lostItemId, aiMatches.foundItemId],
          set: {
            score: scored.score,
            textScore: scored.textScore,
            categoryScore: scored.categoryScore,
            colorScore: scored.colorScore,
            imageScore: scored.imageScore,
            locationScore: scored.locationScore,
            timeScore: scored.timeScore,
            reasonsJson: scored.reasons,
            analysisMethod: scored.analysisMethod,
          },
        })
        .returning();

      if (!existing[0] && saved[0]) {
        newMatchCount++;
        // Update item status to matched if still open
        if (lost.status === 'open') {
          await db.update(lostItems).set({ status: 'matched', updatedAt: new Date() }).where(eq(lostItems.id, lost.id));
        }
        if (candidate.c.status === 'open') {
          await db.update(foundItems).set({ status: 'matched', updatedAt: new Date() }).where(eq(foundItems.id, candidate.c.id));
        }

        const label = scored.analysisMethod === 'gemini' ? 'AI match' : 'Estimated match';
        await db
          .insert(notifications)
          .values([
            {
              userId: lost.userId,
              type: 'match_found',
              title: `Possible Match (${scored.score}%) for ${lost.title}`,
              message: `${label} detected with "${candidate.c.title}" found near ${candidate.c.location}.`,
              eventKey: `match_found:${lost.id}:${candidate.c.id}:${lost.userId}`,
              relatedItemType: 'found',
              relatedItemId: candidate.c.id,
              relatedMatchId: saved[0].id,
            },
            {
              userId: candidate.c.userId,
              type: 'match_found',
              title: `Possible Owner Match (${scored.score}%)`,
              message: `Your found report "${candidate.c.title}" matched a lost item near ${lost.location}.`,
              eventKey: `match_found:${lost.id}:${candidate.c.id}:${candidate.c.userId}`,
              relatedItemType: 'lost',
              relatedItemId: lost.id,
              relatedMatchId: saved[0].id,
            },
          ])
          .onConflictDoNothing({ target: notifications.eventKey });
      }
    }
  } else {
    const foundRows = await db.select().from(foundItems).where(eq(foundItems.id, itemId)).limit(1);
    const found = foundRows[0];
    if (!found || found.status === 'returned' || found.status === 'archived') return 0;

    const candidates = await db
      .select()
      .from(lostItems)
      .where(and(ne(lostItems.status, 'returned'), ne(lostItems.status, 'archived')))
      .orderBy(desc(lostItems.createdAt))
      .limit(30);

    if (candidates.length === 0) return 0;
    const [foundImgMap, lostImgMap] = await Promise.all([
      getImagesMap('found', [found.id]),
      getImagesMap('lost', candidates.map((c) => c.id)),
    ]);

    const foundInput: MatchableItemInput = {
      id: found.id,
      title: found.title,
      category: found.category,
      description: found.description,
      color: found.color,
      eventDate: found.foundDate,
      eventTime: found.foundTime,
      location: found.location,
      aiVisualTags: found.aiVisualTags ?? [],
      primaryImageUrl: foundImgMap.get(found.id)?.[0]?.imageUrl ?? null,
      primaryImageLabel: foundImgMap.get(found.id)?.[0]?.aiLabel ?? null,
    };

    const ranked = candidates
      .map((c) => {
        const lostInput: MatchableItemInput = {
          id: c.id,
          title: c.title,
          category: c.category,
          description: c.description,
          color: c.color,
          eventDate: c.lostDate,
          eventTime: c.lostTime,
          location: c.location,
          aiVisualTags: c.aiVisualTags ?? [],
          primaryImageUrl: lostImgMap.get(c.id)?.[0]?.imageUrl ?? null,
          primaryImageLabel: lostImgMap.get(c.id)?.[0]?.aiLabel ?? null,
        };
        return { c, lostInput, pre: computeSimilarityFallback(lostInput, foundInput) };
      })
      .sort((a, b) => b.pre.score - a.pre.score)
      .slice(0, 5);

    for (const candidate of ranked) {
      if (candidate.pre.score < 38) continue;
      const scored = useGemini
        ? await scoreMatchPair(candidate.lostInput, foundInput)
        : candidate.pre;
      if (scored.score < MIN_MATCH_SCORE) continue;

      const existing = await db
        .select({ id: aiMatches.id })
        .from(aiMatches)
        .where(
          and(
            eq(aiMatches.lostItemId, candidate.c.id),
            eq(aiMatches.foundItemId, found.id),
          ),
        )
        .limit(1);

      const saved = await db
        .insert(aiMatches)
        .values({
          lostItemId: candidate.c.id,
          foundItemId: found.id,
          score: scored.score,
          textScore: scored.textScore,
          categoryScore: scored.categoryScore,
          colorScore: scored.colorScore,
          imageScore: scored.imageScore,
          locationScore: scored.locationScore,
          timeScore: scored.timeScore,
          reasonsJson: scored.reasons,
          analysisMethod: scored.analysisMethod,
          status: 'suggested',
        })
        .onConflictDoUpdate({
          target: [aiMatches.lostItemId, aiMatches.foundItemId],
          set: {
            score: scored.score,
            textScore: scored.textScore,
            categoryScore: scored.categoryScore,
            colorScore: scored.colorScore,
            imageScore: scored.imageScore,
            locationScore: scored.locationScore,
            timeScore: scored.timeScore,
            reasonsJson: scored.reasons,
            analysisMethod: scored.analysisMethod,
          },
        })
        .returning();

      if (!existing[0] && saved[0]) {
        newMatchCount++;
        if (found.status === 'open') {
          await db.update(foundItems).set({ status: 'matched', updatedAt: new Date() }).where(eq(foundItems.id, found.id));
        }
        if (candidate.c.status === 'open') {
          await db.update(lostItems).set({ status: 'matched', updatedAt: new Date() }).where(eq(lostItems.id, candidate.c.id));
        }

        const label = scored.analysisMethod === 'gemini' ? 'AI match' : 'Estimated match';
        await db
          .insert(notifications)
          .values([
            {
              userId: candidate.c.userId,
              type: 'match_found',
              title: `Possible Match (${scored.score}%) for ${candidate.c.title}`,
              message: `${label} detected with "${found.title}" found near ${found.location}.`,
              eventKey: `match_found:${candidate.c.id}:${found.id}:${candidate.c.userId}`,
              relatedItemType: 'found',
              relatedItemId: found.id,
              relatedMatchId: saved[0].id,
            },
            {
              userId: found.userId,
              type: 'match_found',
              title: `Possible Owner Match (${scored.score}%)`,
              message: `Your found report "${found.title}" matched a lost item near ${candidate.c.location}.`,
              eventKey: `match_found:${candidate.c.id}:${found.id}:${found.userId}`,
              relatedItemType: 'lost',
              relatedItemId: candidate.c.id,
              relatedMatchId: saved[0].id,
            },
          ])
          .onConflictDoNothing({ target: notifications.eventKey });
      }
    }
  }

  return newMatchCount;
}

export async function notifyWatchlistSubscribers(found: {
  id: number;
  userId: number;
  title: string;
  category: string;
  location: string;
  color: string;
}): Promise<number> {
  const subs = await db
    .select()
    .from(watchlistSubscriptions)
    .where(eq(watchlistSubscriptions.category, found.category));

  const matched = subs.filter(
    (s) =>
      s.userId !== found.userId &&
      (!s.location || s.location === 'All' || s.location === found.location),
  );
  if (matched.length === 0) return 0;

  const payloads = matched.map((s) => ({
    userId: s.userId,
    type: 'watchlist_alert',
    title: `Watchlist Alert: ${found.category} Found`,
    message: `A ${found.color.toLowerCase()} "${found.title}" was reported found near ${found.location}.`,
    eventKey: `watchlist_alert:found:${found.id}:${s.userId}`,
    relatedItemType: 'found',
    relatedItemId: found.id,
  }));

  await db
    .insert(notifications)
    .values(payloads)
    .onConflictDoNothing({ target: notifications.eventKey });

  return payloads.length;
}
