import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  role: text('role').notNull().default('student'),
  usn: text('usn'),
  department: text('department'),
  semester: text('semester'),
  isActive: boolean('is_active').notNull().default(true),
  profileComplete: boolean('profile_complete').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const lostItems = pgTable('lost_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  color: text('color').notNull(),
  lostDate: text('lost_date').notNull(),
  lostTime: text('lost_time'),
  location: text('location').notNull(),
  privateProofNotes: text('private_proof_notes'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  aiSuggestedCategory: text('ai_suggested_category'),
  aiVisualTags: jsonb('ai_visual_tags').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('open'),
  isDuplicateFlagged: boolean('is_duplicate_flagged').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const foundItems = pgTable('found_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  color: text('color').notNull(),
  foundDate: text('found_date').notNull(),
  foundTime: text('found_time'),
  location: text('location').notNull(),
  privateNotes: text('private_notes'),
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  aiSuggestedCategory: text('ai_suggested_category'),
  aiVisualTags: jsonb('ai_visual_tags').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('open'),
  isDuplicateFlagged: boolean('is_duplicate_flagged').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const itemImages = pgTable('item_images', {
  id: serial('id').primaryKey(),
  itemType: text('item_type').notNull(), // 'lost' | 'found'
  itemId: integer('item_id').notNull(),
  imageUrl: text('image_url').notNull(),
  mimeType: text('mime_type').notNull(),
  aiLabel: text('ai_label'),
  aiDominantColor: text('ai_dominant_color'),
  aiDescription: text('ai_description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiMatches = pgTable(
  'ai_matches',
  {
    id: serial('id').primaryKey(),
    lostItemId: integer('lost_item_id')
      .references(() => lostItems.id, { onDelete: 'cascade' })
      .notNull(),
    foundItemId: integer('found_item_id')
      .references(() => foundItems.id, { onDelete: 'cascade' })
      .notNull(),
    score: integer('score').notNull(),
    textScore: integer('text_score').notNull().default(0),
    categoryScore: integer('category_score').notNull().default(0),
    colorScore: integer('color_score').notNull().default(0),
    imageScore: integer('image_score').notNull().default(0),
    locationScore: integer('location_score').notNull().default(0),
    timeScore: integer('time_score').notNull().default(0),
    reasonsJson: jsonb('reasons_json').$type<string[]>().notNull().default([]),
    analysisMethod: text('analysis_method').notNull().default('similarity_fallback'),
    status: text('status').notNull().default('suggested'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('ai_matches_lost_found_uidx').on(table.lostItemId, table.foundItemId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    eventKey: text('event_key'),
    relatedItemType: text('related_item_type'),
    relatedItemId: integer('related_item_id'),
    relatedMatchId: integer('related_match_id'),
    relatedClaimId: integer('related_claim_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('notifications_event_key_uidx').on(table.eventKey),
  ],
);

export const claimRequests = pgTable('claim_requests', {
  id: serial('id').primaryKey(),
  foundItemId: integer('found_item_id')
    .references(() => foundItems.id, { onDelete: 'cascade' })
    .notNull(),
  lostItemId: integer('lost_item_id').references(() => lostItems.id, {
    onDelete: 'set null',
  }),
  claimantId: integer('claimant_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  proofDetails: text('proof_details').notNull(),
  verificationAnswers: jsonb('verification_answers')
    .$type<Array<{ question: string; answer: string }>>()
    .notNull()
    .default([]),
  additionalNotes: text('additional_notes'),
  status: text('status').notNull().default('pending'),
  adminReviewerId: integer('admin_reviewer_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  reviewNotes: text('review_notes'),
  handoverCode: text('handover_code'),
  handoverCodeHash: text('handover_code_hash'),
  handoverExpiresAt: timestamp('handover_expires_at'),
  handoverVerifiedAt: timestamp('handover_verified_at'),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const watchlistSubscriptions = pgTable(
  'watchlist_subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(),
    location: text('location'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('watchlist_user_category_uidx').on(table.userId, table.category),
  ],
);

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull(), // 'user' | 'assistant'
  content: text('content').notNull(),
  suggestedLinks: jsonb('suggested_links')
    .$type<Array<{ label: string; route: string }>>()
    .notNull()
    .default([]),
  referencedItems: jsonb('referenced_items')
    .$type<Array<{ itemType: 'lost' | 'found'; id: number; title: string; location: string; status: string }>>()
    .notNull()
    .default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const returnedItems = pgTable('returned_items', {
  id: serial('id').primaryKey(),
  foundItemId: integer('found_item_id')
    .references(() => foundItems.id, { onDelete: 'cascade' })
    .notNull(),
  lostItemId: integer('lost_item_id').references(() => lostItems.id, {
    onDelete: 'set null',
  }),
  claimRequestId: integer('claim_request_id').references(() => claimRequests.id, {
    onDelete: 'set null',
  }),
  ownerId: integer('owner_id').references(() => users.id, { onDelete: 'set null' }),
  finderId: integer('finder_id').references(() => users.id, { onDelete: 'set null' }),
  verifiedByAdminId: integer('verified_by_admin_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  handoverLocation: text('handover_location').notNull(),
  handoverNotes: text('handover_notes'),
  returnedAt: timestamp('returned_at').defaultNow().notNull(),
});

export const feedback = pgTable('feedback', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  returnedItemId: integer('returned_item_id').references(() => returnedItems.id, {
    onDelete: 'set null',
  }),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  lostItems: many(lostItems),
  foundItems: many(foundItems),
  notifications: many(notifications),
  claims: many(claimRequests),
  feedback: many(feedback),
  watchlist: many(watchlistSubscriptions),
  chatMessages: many(chatMessages),
}));

export const lostItemsRelations = relations(lostItems, ({ one, many }) => ({
  reporter: one(users, { fields: [lostItems.userId], references: [users.id] }),
  matches: many(aiMatches),
}));

export const foundItemsRelations = relations(foundItems, ({ one, many }) => ({
  reporter: one(users, { fields: [foundItems.userId], references: [users.id] }),
  matches: many(aiMatches),
  claims: many(claimRequests),
}));

export const aiMatchesRelations = relations(aiMatches, ({ one }) => ({
  lostItem: one(lostItems, { fields: [aiMatches.lostItemId], references: [lostItems.id] }),
  foundItem: one(foundItems, { fields: [aiMatches.foundItemId], references: [foundItems.id] }),
}));

export const claimRequestsRelations = relations(claimRequests, ({ one }) => ({
  foundItem: one(foundItems, { fields: [claimRequests.foundItemId], references: [foundItems.id] }),
  lostItem: one(lostItems, { fields: [claimRequests.lostItemId], references: [lostItems.id] }),
  claimant: one(users, { fields: [claimRequests.claimantId], references: [users.id] }),
}));

