import { GoogleGenAI } from '@google/genai';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_COLORS,
  LOCATION_PROXIMITY,
} from '../shared/constants.ts';
import { readImageAsBase64ForAi } from './uploads.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Ordered model preference: gemini-3.5-flash-lite avoids the strict 20 RPD free-tier
// ceiling on gemini-helium while supporting multimodal + JSON schema interactions.
const MODEL_CANDIDATES: ReadonlyArray<{ model: string; thinkingLevel: 'minimal' | 'low' }> = [
  { model: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
  { model: 'gemini-helium', thinkingLevel: 'low' },
];

// Tracks temporary per-model cooldown windows after 429 rate-limit responses so we
// do not repeatedly hammer an exhausted model or flood server logs.
const modelCooldownUntil = new Map<string, number>();

function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: unknown; code?: unknown; message?: unknown; name?: unknown };
  if (e.status === 429 || e.code === 429 || e.code === 'too_many_requests' || e.name === 'RateLimitError') {
    return true;
  }
  const msg = String(e.message ?? '').toLowerCase();
  return msg.includes('429') || msg.includes('rate limit') || msg.includes('too_many_requests') || msg.includes('resource_exhausted');
}

function parseRetryDelayMs(err: unknown): number {
  const msg = String((err as { message?: unknown })?.message ?? '');
  const match = msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (match && (match[1] || match[2] || match[3])) {
    const hours = Number(match[1] ?? 0);
    const minutes = Number(match[2] ?? 0);
    const seconds = Number(match[3] ?? 0);
    const parsedMs = (hours * 3600 + minutes * 60 + seconds) * 1000;
    // Cap at 30 minutes so upgrading a key or quota reset recovers promptly.
    return Math.min(Math.max(parsedMs, 30_000), 30 * 60_000);
  }
  return 60_000;
}

function logGeminiWarning(context: string, err: unknown): void {
  if (isRateLimitError(err)) {
    const msg = String((err as { message?: unknown })?.message ?? 'Rate limit exceeded').split('\n')[0];
    console.warn(`${context} (rate limit, using fallback): ${msg}`);
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  console.warn(`${context}, using fallback: ${msg}`);
}

type InteractionCreateParams = Parameters<GoogleGenAI['interactions']['create']>[0];
type InteractionResult = Exclude<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  AsyncIterable<unknown>
>;

async function createInteractionWithFallback(
  ai: GoogleGenAI,
  request: Omit<InteractionCreateParams, 'model' | 'generation_config' | 'store' | 'stream'>,
): Promise<InteractionResult> {
  const now = Date.now();
  let lastError: unknown = null;

  for (const candidate of MODEL_CANDIDATES) {
    const cooledUntil = modelCooldownUntil.get(candidate.model) ?? 0;
    if (cooledUntil > now) {
      continue;
    }

    try {
      const interaction = await ai.interactions.create({
        ...request,
        model: candidate.model,
        generation_config: { thinking_level: candidate.thinkingLevel },
        store: false,
        stream: false,
      } as InteractionCreateParams);
      return interaction as InteractionResult;
    } catch (err) {
      lastError = err;
      if (isRateLimitError(err)) {
        const delayMs = parseRetryDelayMs(err);
        modelCooldownUntil.set(candidate.model, Date.now() + delayMs);
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error('All configured Gemini models are temporarily rate-limited.');
}

// Short in-memory cache for identical smart-search queries to save API quota.
const smartSearchCache = new Map<string, { value: SmartSearchParsed; expiresAt: number }>();
const SMART_SEARCH_CACHE_TTL_MS = 5 * 60_000;
const SMART_SEARCH_CACHE_MAX = 100;

// Semantic synonym clusters so fallback matching genuinely catches paraphrases
const SYNONYM_GROUPS: string[][] = [
  ['earbuds', 'earphones', 'airpods', 'buds', 'headphones', 'headset', 'earpiece', 'tws', 'in-ear'],
  ['bluetooth', 'wireless', 'cordless', 'bt'],
  ['bottle', 'flask', 'thermos', 'sipper', 'tumbler', 'hydro', 'waterbottle'],
  ['calculator', 'calc', 'scientific', 'casio', 'fx'],
  ['backpack', 'bag', 'rucksack', 'knapsack', 'daypack', 'schoolbag', 'satchel'],
  ['wallet', 'purse', 'billfold', 'cardholder', 'clutch', 'pouch'],
  ['id', 'identity', 'card', 'badge', 'lanyard', 'smartcard', 'studentid'],
  ['notebook', 'book', 'journal', 'register', 'diary', 'textbook', 'notes', 'record'],
  ['phone', 'smartphone', 'mobile', 'cellphone', 'iphone', 'android'],
  ['laptop', 'notebook', 'macbook', 'chromebook', 'ultrabook', 'computer'],
  ['charger', 'adapter', 'powerbrick', 'cable', 'cord', 'type-c', 'usbc'],
  ['pen', 'pencil', 'marker', 'stylus', 'stationery', 'compass', 'ruler'],
  ['spectacles', 'glasses', 'eyeglasses', 'frames', 'shades', 'sunglasses'],
  ['key', 'keys', 'keychain', 'keyring', 'fob'],
  ['black', 'matteblack', 'charcoal', 'onyx', 'ebony', 'jet'],
  ['navy', 'darkblue', 'midnightblue', 'indigo', 'blue', 'cobalt', 'royal'],
  ['grey', 'gray', 'silver', 'metallic', 'steel', 'ash', 'slate'],
  ['brown', 'tan', 'leather', 'chocolate', 'chestnut', 'camel'],
  ['white', 'ivory', 'cream', 'offwhite', 'pearl'],
  ['library', 'reading', 'study', 'hall', 'bookshelf', 'desk'],
  ['canteen', 'cafeteria', 'mess', 'foodcourt', 'cafe'],
  ['classroom', 'class', 'lecture', 'room', 'hall', 'bench'],
  ['lab', 'laboratory', 'computerlab', 'physicslab', 'chemistrylab'],
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'close', 'from', 'that', 'this', 'was',
  'were', 'have', 'has', 'had', 'found', 'lost', 'left', 'dropped', 'missing',
  'item', 'very', 'just', 'inside', 'outside', 'around', 'next', 'over', 'into',
  'under', 'about', 'after', 'before', 'please', 'anyone', 'saw', 'help', 'mine',
  'my', 'a', 'an', 'in', 'on', 'at', 'to', 'of', 'it', 'is', 'by', 'i', 'me',
  'some', 'one', 'color', 'colour', 'look', 'looks', 'looking',
]);

const TOKEN_TO_CANON = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  const canonical = group[0]!;
  for (const term of group) {
    TOKEN_TO_CANON.set(term, canonical);
  }
}

function tokenizeAndExpand(text: string): Set<string> {
  const normalized = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const rawTokens = normalized.split(' ').filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  const result = new Set<string>();
  for (const t of rawTokens) {
    result.add(t);
    const canon = TOKEN_TO_CANON.get(t);
    if (canon) result.add(`~${canon}`);
  }
  return result;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function colorGroupScore(colorA: string, colorB: string): number {
  const a = colorA.trim().toLowerCase();
  const b = colorB.trim().toLowerCase();
  if (!a || !b) return 0.3;
  if (a === b) return 1.0;

  const groups: string[][] = [
    ['black', 'charcoal', 'dark'],
    ['navy blue', 'navy', 'blue', 'sky blue', 'dark blue', 'indigo'],
    ['grey', 'gray', 'silver', 'metallic'],
    ['white', 'ivory', 'cream'],
    ['brown', 'tan', 'beige', 'gold'],
    ['red', 'maroon', 'crimson', 'pink'],
    ['green', 'olive', 'teal'],
    ['yellow', 'orange', 'gold'],
    ['purple', 'violet', 'indigo'],
  ];
  for (const grp of groups) {
    const inA = grp.some((c) => a.includes(c));
    const inB = grp.some((c) => b.includes(c));
    if (inA && inB) return 0.82;
  }
  return 0.12;
}

function dateProximityScore(dateA: string, dateB: string): { score: number; diffDays: number } {
  const dA = new Date(dateA);
  const dB = new Date(dateB);
  if (Number.isNaN(dA.getTime()) || Number.isNaN(dB.getTime())) {
    return { score: 0.5, diffDays: 999 };
  }
  const diffDays = Math.abs(Math.round((dA.getTime() - dB.getTime()) / (1000 * 60 * 60 * 24)));
  if (diffDays === 0) return { score: 1.0, diffDays };
  if (diffDays === 1) return { score: 0.92, diffDays };
  if (diffDays <= 3) return { score: 0.8, diffDays };
  if (diffDays <= 7) return { score: 0.62, diffDays };
  if (diffDays <= 14) return { score: 0.42, diffDays };
  if (diffDays <= 30) return { score: 0.25, diffDays };
  return { score: 0.1, diffDays };
}

export interface ImageAnalysisResult {
  suggestedCategory: string;
  dominantColor: string;
  objectLabel: string;
  visualTags: string[];
  description: string;
  method: 'gemini' | 'similarity_fallback';
}

export async function analyzeItemImage(
  base64Data: string,
  mimeType: string,
): Promise<ImageAnalysisResult> {
  const ai = getGeminiClient();
  if (!ai) {
    return {
      suggestedCategory: 'Others',
      dominantColor: 'Black',
      objectLabel: 'Uploaded item photo',
      visualTags: ['photo uploaded'],
      description: 'Automatic image vision is currently unavailable. Please confirm the category and color manually.',
      method: 'similarity_fallback',
    };
  }

  try {
    const interaction = await createInteractionWithFallback(ai, {
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text:
            `Analyze this photograph of a lost or found college campus item. ` +
            `Select the best category strictly from: ${ITEM_CATEGORIES.join(', ')}. ` +
            `Select the dominant color strictly from: ${ITEM_COLORS.join(', ')}. ` +
            `Return a concise objectLabel (2-4 words), 3-6 visualTags (lowercase keywords describing shape, material, finish, or distinctive visible parts), and a short factual 1-sentence description without guessing private personal details.`,
        },
      ],
      system_instruction:
        'You are a careful computer-vision assistant for a college lost-and-found portal. Only describe clearly visible object properties.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            suggestedCategory: { type: 'string' },
            dominantColor: { type: 'string' },
            objectLabel: { type: 'string' },
            visualTags: { type: 'array', items: { type: 'string' } },
            description: { type: 'string' },
          },
          required: ['suggestedCategory', 'dominantColor', 'objectLabel', 'visualTags', 'description'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<ImageAnalysisResult>;
    const validCategory = ITEM_CATEGORIES.includes(parsed.suggestedCategory as (typeof ITEM_CATEGORIES)[number])
      ? parsed.suggestedCategory!
      : 'Others';
    const validColor = ITEM_COLORS.includes(parsed.dominantColor as (typeof ITEM_COLORS)[number])
      ? parsed.dominantColor!
      : 'Black';

    return {
      suggestedCategory: validCategory,
      dominantColor: validColor,
      objectLabel: typeof parsed.objectLabel === 'string' && parsed.objectLabel.trim()
        ? parsed.objectLabel.trim().slice(0, 60)
        : 'Campus item',
      visualTags: Array.isArray(parsed.visualTags)
        ? parsed.visualTags.filter((t): t is string => typeof t === 'string').slice(0, 8)
        : [],
      description: typeof parsed.description === 'string'
        ? parsed.description.trim().slice(0, 240)
        : '',
      method: 'gemini',
    };
  } catch (err) {
    logGeminiWarning('Gemini image analysis unavailable', err);
    return {
      suggestedCategory: 'Others',
      dominantColor: 'Black',
      objectLabel: 'Uploaded item photo',
      visualTags: ['photo uploaded'],
      description: 'AI vision could not process this image right now. Please confirm the category and color manually.',
      method: 'similarity_fallback',
    };
  }
}

export interface MatchableItemInput {
  id: number;
  title: string;
  category: string;
  description: string;
  color: string;
  eventDate: string;
  eventTime: string | null;
  location: string;
  aiVisualTags: string[];
  primaryImageUrl: string | null;
  primaryImageLabel: string | null;
}

export interface MatchScoreOutput {
  score: number;
  textScore: number;
  categoryScore: number;
  colorScore: number;
  imageScore: number;
  locationScore: number;
  timeScore: number;
  reasons: string[];
  analysisMethod: 'gemini' | 'similarity_fallback';
}

export function computeSimilarityFallback(
  lost: MatchableItemInput,
  found: MatchableItemInput,
): MatchScoreOutput {
  const lostTokens = tokenizeAndExpand(`${lost.title} ${lost.description}`);
  const foundTokens = tokenizeAndExpand(`${found.title} ${found.description}`);

  // Also check canonical concept overlap specifically
  const lostCanons = new Set([...lostTokens].filter((t) => t.startsWith('~')));
  const foundCanons = new Set([...foundTokens].filter((t) => t.startsWith('~')));

  const rawTextSim = jaccardSimilarity(lostTokens, foundTokens);
  const canonSim = jaccardSimilarity(lostCanons, foundCanons);
  const textNorm = Math.min(1, Math.max(rawTextSim * 1.4, canonSim * 1.15, rawTextSim * 0.6 + canonSim * 0.7));

  const categoryNorm = lost.category.toLowerCase() === found.category.toLowerCase()
    ? 1.0
    : (lost.category === 'Earphones' && found.category === 'Electronics') ||
      (lost.category === 'Electronics' && found.category === 'Earphones') ||
      (lost.category === 'Calculators' && found.category === 'Electronics') ||
      (lost.category === 'Electronics' && found.category === 'Calculators')
      ? 0.65
      : 0.05;

  const colorNorm = colorGroupScore(lost.color, found.color);
  const locationNorm = LOCATION_PROXIMITY[lost.location]?.[found.location] ?? 0.45;
  const { score: timeNorm, diffDays } = dateProximityScore(lost.eventDate, found.eventDate);

  // Image similarity fallback using AI visual tags & labels when available
  const lostTags = tokenizeAndExpand(`${lost.aiVisualTags.join(' ')} ${lost.primaryImageLabel ?? ''}`);
  const foundTags = tokenizeAndExpand(`${found.aiVisualTags.join(' ')} ${found.primaryImageLabel ?? ''}`);
  let imageNorm = 0;
  const hasAnyImage = Boolean(lost.primaryImageUrl || found.primaryImageUrl);
  if (lostTags.size > 0 && foundTags.size > 0) {
    imageNorm = Math.min(1, jaccardSimilarity(lostTags, foundTags) * 1.35 + (colorNorm >= 0.8 ? 0.15 : 0));
  } else if (hasAnyImage && categoryNorm >= 0.65 && colorNorm >= 0.8) {
    imageNorm = 0.55;
  } else if (!hasAnyImage) {
    imageNorm = 0;
  }

  // Weighted aggregate score
  const totalWeight = hasAnyImage ? 1.0 : 0.88;
  const weighted =
    (textNorm * 0.34 +
      categoryNorm * 0.2 +
      colorNorm * 0.12 +
      locationNorm * 0.16 +
      timeNorm * 0.06 +
      (hasAnyImage ? imageNorm * 0.12 : 0)) /
    totalWeight;

  const score = Math.round(Math.max(0, Math.min(99, weighted * 100)));

  const reasons: string[] = [];
  if (categoryNorm === 1) {
    reasons.push(`Exact category match (${lost.category}).`);
  } else if (categoryNorm >= 0.6) {
    reasons.push(`Closely related categories (${lost.category} and ${found.category}).`);
  }
  if (textNorm >= 0.55) {
    const sharedConcepts = [...lostCanons]
      .filter((c) => foundCanons.has(c))
      .map((c) => c.slice(1))
      .slice(0, 4);
    reasons.push(
      sharedConcepts.length > 0
        ? `Strong semantic wording overlap (${sharedConcepts.join(', ')}).`
        : 'High description similarity between both reports.',
    );
  } else if (textNorm >= 0.28) {
    reasons.push('Partial keyword overlap in item title and description.');
  }
  if (colorNorm === 1) {
    reasons.push(`Identical color reported (${lost.color}).`);
  } else if (colorNorm >= 0.8) {
    reasons.push(`Matching color family (${lost.color} / ${found.color}).`);
  }
  if (locationNorm === 1) {
    reasons.push(`Same campus location (${lost.location}).`);
  } else if (locationNorm >= 0.68) {
    reasons.push(`Nearby campus areas (${lost.location} and ${found.location}).`);
  }
  if (diffDays <= 1) {
    reasons.push(diffDays === 0 ? 'Reported on the same day.' : 'Reported within 1 day of each other.');
  } else if (diffDays <= 7) {
    reasons.push(`Reported ${diffDays} days apart.`);
  }
  if (imageNorm >= 0.55) {
    reasons.push('Visual attributes from uploaded photo metadata align.');
  }
  if (reasons.length === 0) {
    reasons.push('Estimated comparison across item metadata, location, and timing.');
  }

  return {
    score,
    textScore: Math.round(textNorm * 100),
    categoryScore: Math.round(categoryNorm * 100),
    colorScore: Math.round(colorNorm * 100),
    imageScore: Math.round(imageNorm * 100),
    locationScore: Math.round(locationNorm * 100),
    timeScore: Math.round(timeNorm * 100),
    reasons,
    analysisMethod: 'similarity_fallback',
  };
}

export async function scoreMatchPair(
  lost: MatchableItemInput,
  found: MatchableItemInput,
): Promise<MatchScoreOutput> {
  const baseline = computeSimilarityFallback(lost, found);
  const ai = getGeminiClient();
  if (!ai) {
    return baseline;
  }

  try {
    const contentBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [];

    const lostImg = lost.primaryImageUrl ? readImageAsBase64ForAi(lost.primaryImageUrl) : null;
    const foundImg = found.primaryImageUrl ? readImageAsBase64ForAi(found.primaryImageUrl) : null;

    if (lostImg) {
      contentBlocks.push({ type: 'text', text: 'LOST ITEM PHOTOGRAPH:' });
      contentBlocks.push({ type: 'image', mime_type: lostImg.mimeType, data: lostImg.base64 });
    }
    if (foundImg) {
      contentBlocks.push({ type: 'text', text: 'FOUND ITEM PHOTOGRAPH:' });
      contentBlocks.push({ type: 'image', mime_type: foundImg.mimeType, data: foundImg.base64 });
    }

    contentBlocks.push({
      type: 'text',
      text:
        `Evaluate whether these two campus lost-and-found reports describe the SAME physical item.\n\n` +
        `LOST REPORT:\n` +
        `- Title: ${lost.title}\n- Category: ${lost.category}\n- Color: ${lost.color}\n` +
        `- Description: ${lost.description}\n- Location: ${lost.location}\n- Date: ${lost.eventDate} ${lost.eventTime ?? ''}\n\n` +
        `FOUND REPORT:\n` +
        `- Title: ${found.title}\n- Category: ${found.category}\n- Color: ${found.color}\n` +
        `- Description: ${found.description}\n- Location: ${found.location}\n- Date: ${found.eventDate} ${found.eventTime ?? ''}\n\n` +
        `Recognize semantic paraphrases (e.g. "black Bluetooth earbuds" vs "black wireless earphones"). ` +
        `Compare visual cues closely if photographs are provided. Score each factor 0-100 (integer) and provide 2-4 concise, factual reasons explaining the score.`,
    });

    const interaction = await createInteractionWithFallback(ai, {
      input: contentBlocks,
      system_instruction:
        'You are the semantic and visual matching engine for CampusFind, a college lost-and-found platform. Be objective and calibrated: unrelated items must score below 35; strong semantic/visual matches score 75-97.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            score: { type: 'integer' },
            textScore: { type: 'integer' },
            categoryScore: { type: 'integer' },
            colorScore: { type: 'integer' },
            imageScore: { type: 'integer' },
            locationScore: { type: 'integer' },
            timeScore: { type: 'integer' },
            reasons: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'score',
            'textScore',
            'categoryScore',
            'colorScore',
            'imageScore',
            'locationScore',
            'timeScore',
            'reasons',
          ],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<MatchScoreOutput>;
    const clamp = (n: unknown, fallback: number) =>
      typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;

    return {
      score: clamp(parsed.score, baseline.score),
      textScore: clamp(parsed.textScore, baseline.textScore),
      categoryScore: clamp(parsed.categoryScore, baseline.categoryScore),
      colorScore: clamp(parsed.colorScore, baseline.colorScore),
      imageScore: clamp(parsed.imageScore, baseline.imageScore),
      locationScore: clamp(parsed.locationScore, baseline.locationScore),
      timeScore: clamp(parsed.timeScore, baseline.timeScore),
      reasons:
        Array.isArray(parsed.reasons) && parsed.reasons.length > 0
          ? parsed.reasons.filter((r): r is string => typeof r === 'string').slice(0, 5)
          : baseline.reasons,
      analysisMethod: 'gemini',
    };
  } catch (err) {
    logGeminiWarning('Gemini match scoring unavailable', err);
    return baseline;
  }
}

export function detectDuplicateScore(
  a: { title: string; category: string; location: string; color: string; description: string },
  b: { title: string; category: string; location: string; color: string; description: string },
): number {
  const tokensA = tokenizeAndExpand(`${a.title} ${a.description}`);
  const tokensB = tokenizeAndExpand(`${b.title} ${b.description}`);
  const textSim = jaccardSimilarity(tokensA, tokensB);
  const sameCategory = a.category === b.category ? 1 : 0;
  const sameLocation = a.location === b.location ? 1 : 0;
  const colorSim = colorGroupScore(a.color, b.color);
  return Math.round((textSim * 0.5 + sameCategory * 0.25 + sameLocation * 0.15 + colorSim * 0.1) * 100);
}

export function expandSearchTerms(text: string): Set<string> {
  return tokenizeAndExpand(text);
}

export interface SmartSearchParsed {
  keywords: string[];
  category: string | null;
  color: string | null;
  location: string | null;
  itemType: 'all' | 'lost' | 'found';
  dateFrom: string | null;
  dateTo: string | null;
  explanation: string;
  method: 'gemini' | 'similarity_fallback';
}

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function parseSmartSearchFallback(rawQuery: string): SmartSearchParsed {
  const q = rawQuery.trim().toLowerCase();

  let itemType: 'all' | 'lost' | 'found' = 'all';
  const mentionsLost = /\b(lost|missing|misplaced|dropped)\b/.test(q);
  const mentionsFound = /\b(found|recovered|picked up|turned in)\b/.test(q);
  if (mentionsLost && !mentionsFound) itemType = 'lost';
  if (mentionsFound && !mentionsLost) itemType = 'found';

  const colorAliases: Array<[string, string]> = [
    ['navy blue', 'Navy Blue'],
    ['dark blue', 'Navy Blue'],
    ['navy', 'Navy Blue'],
    ['black', 'Black'],
    ['charcoal', 'Black'],
    ['white', 'White'],
    ['cream', 'White'],
    ['ivory', 'White'],
    ['silver', 'Silver'],
    ['metallic', 'Silver'],
    ['grey', 'Grey'],
    ['gray', 'Grey'],
    ['blue', 'Blue'],
    ['brown', 'Brown'],
    ['leather', 'Brown'],
    ['tan', 'Brown'],
    ['red', 'Red'],
    ['maroon', 'Red'],
    ['green', 'Green'],
    ['yellow', 'Yellow'],
    ['pink', 'Pink'],
    ['purple', 'Purple'],
    ['orange', 'Orange'],
    ['gold', 'Gold'],
  ];
  let color: string | null = null;
  for (const [alias, canonical] of colorAliases) {
    const re = new RegExp(`\\b${alias}\\b`);
    if (re.test(q)) {
      color = canonical;
      break;
    }
  }

  const categoryAliases: Array<[RegExp, string]> = [
    [/\b(id card|identity card|student id|smart card|badge|lanyard)\b/, 'ID Card'],
    [/\b(earbuds?|earphones?|airpods?|buds|headphones?|headset|tws)\b/, 'Earphones'],
    [/\b(water bottle|bottle|flask|thermos|sipper|tumbler|hydro)\b/, 'Water Bottles'],
    [/\b(calculators?|calc|casio|scientific)\b/, 'Calculators'],
    [/\b(backpack|rucksack|knapsack|daypack|schoolbag|satchel|bag)\b/, 'Bags'],
    [/\b(wallets?|purse|billfold|cardholder|clutch)\b/, 'Wallets'],
    [/\b(textbook|notebook|books?|journal|diary|register|notes)\b/, 'Books'],
    [/\b(pen|pencil|marker|stylus|stationery|compass|ruler)\b/, 'Stationery'],
    [/\b(laptop|macbook|phone|smartphone|mobile|charger|adapter|powerbank|usb|pendrive|electronics?|watch|smartwatch)\b/, 'Electronics'],
  ];
  let category: string | null = null;
  for (const [re, canonical] of categoryAliases) {
    if (re.test(q)) {
      category = canonical;
      break;
    }
  }

  const locationAliases: Array<[RegExp, string]> = [
    [/\b(library|reading hall|study hall)\b/, 'Library'],
    [/\b(canteen|cafeteria|mess|food court|cafe)\b/, 'Canteen'],
    [/\b(classrooms?|lecture hall|class|room)\b/, 'Classrooms'],
    [/\b(laborator(?:y|ies)|computer lab|physics lab|chemistry lab|labs?)\b/, 'Laboratories'],
    [/\b(playground|ground|sports field|court|stadium)\b/, 'Playground'],
    [/\b(parking(?: area| lot)?|bike stand|lot)\b/, 'Parking Area'],
    [/\b(auditorium|seminar hall|stage)\b/, 'Auditorium'],
    [/\b(college entrance|main gate|entrance|gate)\b/, 'College Entrance'],
    [/\b(hostel|dorm|quarters)\b/, 'Hostel'],
  ];
  let location: string | null = null;
  for (const [re, canonical] of locationAliases) {
    if (re.test(q)) {
      location = canonical;
      break;
    }
  }

  let dateFrom: string | null = null;
  let dateTo: string | null = null;
  if (/\btoday\b/.test(q)) {
    dateFrom = isoDateDaysAgo(0);
    dateTo = isoDateDaysAgo(0);
  } else if (/\byesterday\b/.test(q)) {
    dateFrom = isoDateDaysAgo(1);
    dateTo = isoDateDaysAgo(1);
  } else if (/\b(last week|past week|this week|past 7 days|last 7 days)\b/.test(q)) {
    dateFrom = isoDateDaysAgo(7);
  } else if (/\b(last month|past month|past 30 days|last 30 days)\b/.test(q)) {
    dateFrom = isoDateDaysAgo(30);
  }

  const tokens = tokenizeAndExpand(rawQuery);
  const rawKeywords = [...tokens]
    .filter((t) => !t.startsWith('~') && t.length >= 2)
    .filter(
      (t) =>
        ![
          'today', 'yesterday', 'last', 'past', 'this', 'week', 'month', 'days',
          'show', 'find', 'search', 'where', 'someone', 'anyone', 'report', 'reports',
        ].includes(t),
    )
    .slice(0, 8);

  const parts: string[] = [];
  if (itemType !== 'all') parts.push(`${itemType} items`);
  if (color) parts.push(`color ${color}`);
  if (category) parts.push(`category ${category}`);
  if (location) parts.push(`near ${location}`);
  if (dateFrom) parts.push(dateTo === dateFrom ? `on ${dateFrom}` : `since ${dateFrom}`);
  if (parts.length === 0 && rawKeywords.length > 0) {
    parts.push(`matching "${rawKeywords.join(', ')}"`);
  }

  return {
    keywords: rawKeywords,
    category,
    color,
    location,
    itemType,
    dateFrom,
    dateTo,
    explanation: parts.length > 0
      ? `Filtered using local query parser: ${parts.join(', ')}.`
      : 'Showing reports matching your search text.',
    method: 'similarity_fallback',
  };
}

export async function parseSmartSearchQuery(rawQuery: string): Promise<SmartSearchParsed> {
  const baseline = parseSmartSearchFallback(rawQuery);
  const ai = getGeminiClient();
  if (!ai || rawQuery.trim().length < 2) {
    return baseline;
  }

  const cacheKey = rawQuery.trim().toLowerCase();
  const cached = smartSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  try {
    const todayIso = isoDateDaysAgo(0);
    const interaction = await createInteractionWithFallback(ai, {
      input: [
        {
          type: 'text',
          text:
            `Today's date is ${todayIso}. Parse this natural-language lost-and-found search query into structured filters.\n\n` +
            `Query: "${rawQuery.trim()}"\n\n` +
            `Allowed categories (or null): ${ITEM_CATEGORIES.join(', ')}\n` +
            `Allowed colors (or null): ${ITEM_COLORS.join(', ')}\n` +
            `Allowed locations (or null): ${CAMPUS_LOCATIONS.join(', ')}\n` +
            `Allowed itemType: "all", "lost", or "found".\n` +
            `For relative dates like "yesterday", "today", "last week", compute ISO YYYY-MM-DD dateFrom/dateTo (otherwise null). ` +
            `Return 1-6 concise lowercase keywords for the physical item itself (excluding generic verbs/locations if already captured). ` +
            `Write a brief 1-sentence explanation summarizing how you interpreted the query.`,
        },
      ],
      system_instruction:
        'You are the natural-language search query parser for CampusFind. Only return values from the allowed lists or null when uncertain. Never invent filters not implied by the query.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            keywords: { type: 'array', items: { type: 'string' } },
            category: { type: ['string', 'null'] },
            color: { type: ['string', 'null'] },
            location: { type: ['string', 'null'] },
            itemType: { type: 'string' },
            dateFrom: { type: ['string', 'null'] },
            dateTo: { type: ['string', 'null'] },
            explanation: { type: 'string' },
          },
          required: ['keywords', 'itemType', 'explanation'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<SmartSearchParsed>;
    const isoRe = /^\d{4}-\d{2}-\d{2}$/;

    const validCategory =
      typeof parsed.category === 'string' &&
      ITEM_CATEGORIES.includes(parsed.category as (typeof ITEM_CATEGORIES)[number])
        ? parsed.category
        : baseline.category;
    const validColor =
      typeof parsed.color === 'string' &&
      ITEM_COLORS.includes(parsed.color as (typeof ITEM_COLORS)[number])
        ? parsed.color
        : baseline.color;
    const validLocation =
      typeof parsed.location === 'string' &&
      CAMPUS_LOCATIONS.includes(parsed.location as (typeof CAMPUS_LOCATIONS)[number])
        ? parsed.location
        : baseline.location;
    const validType =
      parsed.itemType === 'lost' || parsed.itemType === 'found' || parsed.itemType === 'all'
        ? parsed.itemType
        : baseline.itemType;

    const result: SmartSearchParsed = {
      keywords: Array.isArray(parsed.keywords)
        ? parsed.keywords
            .filter((k): k is string => typeof k === 'string' && k.trim().length >= 2)
            .map((k) => k.trim().toLowerCase())
            .slice(0, 8)
        : baseline.keywords,
      category: validCategory,
      color: validColor,
      location: validLocation,
      itemType: validType,
      dateFrom: typeof parsed.dateFrom === 'string' && isoRe.test(parsed.dateFrom) ? parsed.dateFrom : baseline.dateFrom,
      dateTo: typeof parsed.dateTo === 'string' && isoRe.test(parsed.dateTo) ? parsed.dateTo : baseline.dateTo,
      explanation:
        typeof parsed.explanation === 'string' && parsed.explanation.trim()
          ? parsed.explanation.trim().slice(0, 220)
          : baseline.explanation,
      method: 'gemini',
    };

    if (smartSearchCache.size >= SMART_SEARCH_CACHE_MAX) {
      const oldestKey = smartSearchCache.keys().next().value;
      if (oldestKey) smartSearchCache.delete(oldestKey);
    }
    smartSearchCache.set(cacheKey, { value: result, expiresAt: Date.now() + SMART_SEARCH_CACHE_TTL_MS });
    return result;
  } catch (err) {
    logGeminiWarning('Gemini smart search parser unavailable', err);
    return baseline;
  }
}

export const ALLOWED_ASSISTANT_ROUTES = new Set([
  'dashboard',
  'browse',
  'report-lost',
  'report-found',
  'matches',
  'campus-map',
  'my-reports',
  'notifications',
  'claims',
  'feedback',
  'assistant',
  'admin-overview',
  'admin-claims',
  'admin-analytics',
  'admin-users',
]);

export interface AssistantChatOutput {
  reply: string;
  suggestedLinks: Array<{ label: string; route: string }>;
  referencedItemKeys: string[];
  method: 'gemini' | 'similarity_fallback';
}

function buildFallbackAssistantReply(
  message: string,
  userRole: 'student' | 'admin',
): AssistantChatOutput {
  const q = message.toLowerCase();
  const links: Array<{ label: string; route: string }> = [];
  if (q.includes('lost') || q.includes('missing') || q.includes('report')) {
    links.push({ label: 'Report Lost Item', route: 'report-lost' });
  }
  if (q.includes('found')) {
    links.push({ label: 'Report Found Item', route: 'report-found' });
  }
  if (q.includes('match')) {
    links.push({ label: 'View AI Matches', route: 'matches' });
  }
  if (q.includes('claim') || q.includes('code') || q.includes('handover') || q.includes('verify')) {
    links.push({ label: 'Claim Requests', route: 'claims' });
  }
  if (q.includes('map') || q.includes('library') || q.includes('canteen') || q.includes('hostel')) {
    links.push({ label: 'Campus Map', route: 'campus-map' });
  }
  if (q.includes('watch') || q.includes('notif') || q.includes('alert')) {
    links.push({ label: 'Notifications & Watchlist', route: 'notifications' });
  }
  if (userRole === 'admin' && (q.includes('analytic') || q.includes('pdf') || q.includes('stat'))) {
    links.push({ label: 'Admin Analytics', route: 'admin-analytics' });
  }
  if (links.length === 0) {
    links.push(
      { label: 'Smart Search', route: 'browse' },
      { label: 'AI Matches', route: 'matches' },
      { label: 'Campus Map', route: 'campus-map' },
    );
  }

  return {
    reply:
      'I am CampusFind Assistant. Live AI chat is temporarily unavailable, so I cannot analyze free-form questions right now. You can use the quick links below to search real campus reports, check AI matches, manage your category watchlist, or verify claim handover codes directly.',
    suggestedLinks: links.slice(0, 4),
    referencedItemKeys: [],
    method: 'similarity_fallback',
  };
}

export async function runAssistantChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  contextJson: string;
  userRole: 'student' | 'admin';
}): Promise<AssistantChatOutput> {
  const ai = getGeminiClient();
  if (!ai) {
    return buildFallbackAssistantReply(params.message, params.userRole);
  }

  const allowedRoutes = [...ALLOWED_ASSISTANT_ROUTES].filter(
    (r) => params.userRole === 'admin' || !r.startsWith('admin-'),
  );

  const recentHistoryText = params.history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.content}`)
    .join('\n');

  try {
    const interaction = await createInteractionWithFallback(ai, {
      input: [
        {
          type: 'text',
          text:
            `LIVE CAMPUSFIND DATABASE SNAPSHOT (JSON — ONLY cite reports, matches, counts, and claims from here):\n` +
            `${params.contextJson}\n\n` +
            (recentHistoryText ? `RECENT CONVERSATION:\n${recentHistoryText}\n\n` : '') +
            `USER QUESTION (${params.userRole}): ${params.message.trim()}\n\n` +
            `Allowed page routes for suggestedLinks: ${allowedRoutes.join(', ')}.\n` +
            `For referencedItemKeys, include ONLY exact "lost:<id>" or "found:<id>" strings that appear in the JSON snapshot above (max 5). If no specific report is relevant, return [].`,
        },
      ],
      system_instruction:
        'You are CampusFind Assistant, the helpful, concise guide inside a college lost-and-found management portal. ' +
        'STRICT GROUNDING RULES: (1) NEVER invent, fabricate, or guess any lost/found item, student name, match score, or claim status not explicitly present in the provided JSON snapshot. ' +
        '(2) If nothing in the database matches what the user asked about, state clearly that no matching report was found in the database right now and suggest setting a category watchlist alert or submitting a report. ' +
        '(3) Never reveal private proof details, anonymous reporter identities, or other users\' handover verification codes. ' +
        '(4) Keep replies crisp, practical, and easy to scan (2-5 short sentences or a brief bullet list). ' +
        'Explain CampusFind workflows accurately: AI Smart Matching runs automatically on submit; Claims require answering category-specific verification questions; Approved claims receive a single-use 6-character handover code that admins or finders verify to finalize return.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            suggestedLinks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  route: { type: 'string' },
                },
                required: ['label', 'route'],
              },
            },
            referencedItemKeys: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['reply', 'suggestedLinks', 'referencedItemKeys'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      reply?: unknown;
      suggestedLinks?: unknown;
      referencedItemKeys?: unknown;
    };

    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim().slice(0, 1600)
        : buildFallbackAssistantReply(params.message, params.userRole).reply;

    const suggestedLinks = Array.isArray(parsed.suggestedLinks)
      ? parsed.suggestedLinks
          .filter(
            (l): l is { label: string; route: string } =>
              Boolean(l) &&
              typeof l === 'object' &&
              typeof (l as { label?: unknown }).label === 'string' &&
              typeof (l as { route?: unknown }).route === 'string' &&
              allowedRoutes.includes((l as { route: string }).route),
          )
          .map((l) => ({ label: l.label.trim().slice(0, 40), route: l.route }))
          .slice(0, 4)
      : [];

    const referencedItemKeys = Array.isArray(parsed.referencedItemKeys)
      ? parsed.referencedItemKeys
          .filter((k): k is string => typeof k === 'string' && /^(lost|found):\d+$/.test(k.trim()))
          .map((k) => k.trim())
          .slice(0, 5)
      : [];

    return { reply, suggestedLinks, referencedItemKeys, method: 'gemini' };
  } catch (err) {
    logGeminiWarning('Gemini assistant chat unavailable', err);
    return buildFallbackAssistantReply(params.message, params.userRole);
  }
}
