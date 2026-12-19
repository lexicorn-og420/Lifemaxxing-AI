import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgPolicy,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';

const rlsUidExpr = sql`uid = NULLIF(current_setting('app.current_firebase_uid', true), '')`;
const rlsUserIdExpr = sql`user_id = NULLIF(current_setting('app.current_user_id', true), '')::integer`;

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name'),
    photoUrl: text('photo_url'),
    activeMode: text('active_mode').default('individual').notNull(),
    activeYear: integer('active_year').default(2026).notNull(),
    ownerLabel: text('owner_label'),
    registrationStatus: text('registration_status').default('pending_consent').notNull(), // pending_consent | active
    registeredAt: timestamp('registered_at'),
    termsAcceptedAt: timestamp('terms_accepted_at'),
    privacyPolicyVersion: text('privacy_policy_version'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  () => [
    pgPolicy('users_self_isolation', {
      for: 'all',
      using: rlsUidExpr,
      withCheck: rlsUidExpr,
    }),
  ]
).enableRLS();

export const importedFiles = pgTable(
  'imported_files',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(), // financial | social | professional | personal
    lane: text('lane').notNull(), // Money | Work | Public | Life | Self | Revenue | Delivery | People | Customers | Decisions
    sourcePlatform: text('source_platform').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    sha256Hash: text('sha256_hash').notNull(),
    parentArchiveName: text('parent_archive_name'),
    status: text('status').notNull().default('queued'), // queued | processing | completed | partial | failed | duplicate
    recordCount: integer('record_count').notNull().default(0),
    dateRangeStart: text('date_range_start'),
    dateRangeEnd: text('date_range_end'),
    privacyClassification: text('privacy_classification').notNull().default('private'), // private | public
    errorMessage: text('error_message'),
    previewExcerpt: text('preview_excerpt'),
    rawPayloadBase64: text('raw_payload_base64'),
    extractedSummary: jsonb('extracted_summary'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    processedAt: timestamp('processed_at'),
  },
  (table) => [
    index('imported_files_user_idx').on(table.userId),
    index('imported_files_hash_idx').on(table.userId, table.sha256Hash),
    pgPolicy('imported_files_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const financialTransactions = pgTable(
  'financial_transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    fileId: integer('file_id')
      .references(() => importedFiles.id, { onDelete: 'cascade' })
      .notNull(),
    txDate: text('tx_date').notNull(), // YYYY-MM-DD
    description: text('description').notNull(),
    debit: numeric('debit', { precision: 14, scale: 2 }),
    credit: numeric('credit', { precision: 14, scale: 2 }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(), // signed (+credit / -debit)
    currency: text('currency').notNull().default('INR'),
    accountMasked: text('account_masked'),
    txReference: text('tx_reference'),
    balance: numeric('balance', { precision: 14, scale: 2 }),
    category: text('category').notNull().default('Other'),
    // Income | Business expenses | Personal expenses | Transfers | Investments | Loans and EMIs | Subscriptions | Utilities | Shopping | Travel | Food | Healthcare | Other
    isTransfer: boolean('is_transfer').notNull().default(false),
    isDuplicate: boolean('is_duplicate').notNull().default(false),
    needsReview: boolean('needs_review').notNull().default(false),
    userConfirmed: boolean('user_confirmed').notNull().default(false),
    confidence: numeric('confidence', { precision: 4, scale: 2 }).notNull().default('0.80'),
    sourceFilename: text('source_filename').notNull(),
    sourceLocationRef: text('source_location_ref').notNull(), // e.g., Page 2 / Row 14
    dedupKey: text('dedup_key').notNull(),
    privacyClassification: text('privacy_classification').notNull().default('private'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('fin_tx_user_date_idx').on(table.userId, table.txDate),
    index('fin_tx_user_dedup_idx').on(table.userId, table.dedupKey),
    pgPolicy('financial_transactions_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const normalizedEvents = pgTable(
  'normalized_events',
  {
    id: serial('id').primaryKey(),
    eventUid: text('event_uid').notNull().unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    mode: text('mode').notNull().default('individual'), // individual | team
    sourcePlatform: text('source_platform').notNull(),
    sourceRecordId: text('source_record_id').notNull(),
    originType: text('origin_type').notNull().default('imported'), // live_api | imported
    eventType: text('event_type').notNull(), // transaction | content_published | milestone | calendar_event | email_thread | document | journal_entry | activity_log | audience_milestone
    category: text('category').notNull(), // Money | Work | Public | Life | Self | Revenue | Delivery | People | Customers | Decisions
    eventDate: text('event_date').notNull(), // YYYY-MM-DD
    eventTimestamp: text('event_timestamp'),
    title: text('title').notNull(),
    description: text('description').notNull(),
    metadata: jsonb('metadata').default({}),
    evidenceRef: text('evidence_ref').notNull(), // exact filename + row/page or API URL
    evidenceQuote: text('evidence_quote'),
    confidence: text('confidence').notNull().default('verified'), // verified | inferred | user_confirmed
    impact: integer('impact').notNull().default(2),
    privacyClassification: text('privacy_classification').notNull().default('private'), // private | public
    verificationStatus: text('verification_status').notNull().default('verified'),
    importedAt: timestamp('imported_at').defaultNow().notNull(),
  },
  (table) => [
    index('norm_events_user_date_idx').on(table.userId, table.eventDate),
    uniqueIndex('norm_events_source_uniq').on(table.userId, table.sourcePlatform, table.sourceRecordId),
    pgPolicy('normalized_events_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const socialConnections = pgTable(
  'social_connections',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    platform: text('platform').notNull(), // instagram | linkedin | google_workspace | facebook | youtube | threads | x
    externalAccountId: text('external_account_id').notNull(),
    accountName: text('account_name').notNull(),
    accountHandle: text('account_handle'),
    accountType: text('account_type').notNull().default('personal'), // personal | creator | business | organization
    status: text('status').notNull().default('available'), // available | connected | auth_required | syncing | partially_available | failed | disconnected | import_available
    grantedPermissions: jsonb('granted_permissions').default([]),
    coverageStart: text('coverage_start'),
    coverageEnd: text('coverage_end'),
    postsCount: integer('posts_count').notNull().default(0),
    lastSyncAt: timestamp('last_sync_at'),
    lastError: text('last_error'),
    backfillStatus: text('backfill_status').notNull().default('idle'), // idle | running | completed | partial | unavailable
    metadata: jsonb('metadata').default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('social_conn_uniq').on(table.userId, table.platform, table.externalAccountId),
    pgPolicy('social_connections_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const socialTokens = pgTable(
  'social_tokens',
  {
    id: serial('id').primaryKey(),
    connectionId: integer('connection_id')
      .references(() => socialConnections.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    accessTokenEnc: text('access_token_enc').notNull(),
    refreshTokenEnc: text('refresh_token_enc'),
    tokenType: text('token_type').default('bearer'),
    expiresAt: timestamp('expires_at'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  () => [
    pgPolicy('social_tokens_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const socialProfiles = pgTable(
  'social_profiles',
  {
    id: serial('id').primaryKey(),
    connectionId: integer('connection_id')
      .references(() => socialConnections.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    platform: text('platform').notNull(),
    platformAccountId: text('platform_account_id').notNull(),
    username: text('username'),
    displayName: text('display_name'),
    accountType: text('account_type'),
    bio: text('bio'),
    followerCount: integer('follower_count'),
    followingCount: integer('following_count'),
    mediaCount: integer('media_count'),
    rawProfile: jsonb('raw_profile').default({}),
    capturedAt: timestamp('captured_at').defaultNow().notNull(),
  },
  () => [
    pgPolicy('social_profiles_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const socialPosts = pgTable(
  'social_posts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    connectionId: integer('connection_id').references(() => socialConnections.id, {
      onDelete: 'set null',
    }),
    platform: text('platform').notNull(),
    platformPostId: text('platform_post_id').notNull(),
    originType: text('origin_type').notNull().default('live_api'), // live_api | imported
    contentType: text('content_type').notNull().default('post'),
    caption: text('caption'),
    publishedAt: text('published_at').notNull(),
    publicUrl: text('public_url'),
    mediaMetadata: jsonb('media_metadata').default({}),
    hashtags: jsonb('hashtags').default([]),
    rawPayload: jsonb('raw_payload').default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('social_posts_uniq').on(table.userId, table.platform, table.platformPostId),
    pgPolicy('social_posts_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const socialMetrics = pgTable(
  'social_metrics',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    postId: integer('post_id').references(() => socialPosts.id, { onDelete: 'cascade' }),
    connectionId: integer('connection_id').references(() => socialConnections.id, {
      onDelete: 'cascade',
    }),
    platform: text('platform').notNull(),
    metricName: text('metric_name').notNull(),
    metricValue: numeric('metric_value', { precision: 16, scale: 2 }).notNull(),
    metricPeriod: text('metric_period').notNull().default('lifetime'), // lifetime | daily | 28d
    sourceRef: text('source_ref'),
    measuredAt: timestamp('measured_at').defaultNow().notNull(),
    collectedAt: timestamp('collected_at').defaultNow().notNull(),
  },
  (table) => [
    index('social_metrics_post_idx').on(table.postId, table.metricName),
    pgPolicy('social_metrics_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const socialSyncLogs = pgTable(
  'social_sync_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    connectionId: integer('connection_id').references(() => socialConnections.id, {
      onDelete: 'cascade',
    }),
    platform: text('platform').notNull(),
    syncType: text('sync_type').notNull(), // backfill | incremental | health | revoke | import
    status: text('status').notNull(), // running | succeeded | partial | failed | unavailable
    recordsFetched: integer('records_fetched').notNull().default(0),
    message: text('message'),
    startedAt: timestamp('started_at').defaultNow().notNull(),
    finishedAt: timestamp('finished_at'),
  },
  () => [
    pgPolicy('social_sync_logs_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const reviewAnalyses = pgTable(
  'review_analyses',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    mode: text('mode').notNull(), // individual | team
    year: integer('year').notNull(),
    ownerLabel: text('owner_label').notNull(),
    analysisJson: jsonb('analysis_json').notNull(),
    askHistoryJson: jsonb('ask_history_json').default([]),
    revisionCount: integer('revision_count').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('review_analyses_uniq').on(table.userId, table.mode, table.year),
    pgPolicy('review_analyses_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    details: jsonb('details').default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  () => [
    pgPolicy('audit_logs_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const memoryChunks = pgTable(
  'memory_chunks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sourceTable: text('source_table').notNull(), // normalized_events | imported_files | weekly_checkins | user_goal_profiles | multimodal
    sourceId: text('source_id').notNull(),
    sourceType: text('source_type').notNull(), // scribble | note | voice_note | call_recording | invoice | receipt | screenshot | financial | social | google_drive | google_tasks | google_calendar | google_photos | gmail | checkin | event
    sourceLabel: text('source_label').notNull(),
    eventDate: text('event_date').notNull(), // YYYY-MM-DD
    lane: text('lane').notNull().default('Work'), // Money | Work | Public | Life | Self
    privacyClassification: text('privacy_classification').notNull().default('private'), // private | public
    chunkIndex: integer('chunk_index').notNull().default(0),
    content: text('content').notNull(),
    metadataJson: jsonb('metadata_json').default({}),
    embedding: vector('embedding', { dimensions: 768 }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('memory_chunks_user_date_idx').on(table.userId, table.eventDate),
    index('memory_chunks_user_source_idx').on(table.userId, table.sourceTable, table.sourceId),
    index('memory_chunks_embedding_hnsw_idx').using('hnsw', table.embedding.op('vector_cosine_ops')),
    pgPolicy('memory_chunks_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const userGoalProfiles = pgTable(
  'user_goal_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull().default(2026),
    wantsJson: jsonb('wants_json').default([]).notNull(),
    assetsJson: jsonb('assets_json').default([]).notNull(),
    acquisitionsJson: jsonb('acquisitions_json').default([]).notNull(),
    constraintsText: text('constraints_text'),
    planningHorizon: text('planning_horizon').default('12 months').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_goal_profiles_uniq').on(table.userId, table.year),
    pgPolicy('user_goal_profiles_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

export const weeklyCheckins = pgTable(
  'weekly_checkins',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    year: integer('year').notNull().default(2026),
    weekNumber: integer('week_number').notNull(),
    checkinDate: text('checkin_date').notNull(), // YYYY-MM-DD
    energyScore: integer('energy_score').notNull().default(3), // 1-5
    focusNote: text('focus_note'),
    winsNote: text('wins_note'),
    blockerNote: text('blocker_note'),
    completedFocusItems: jsonb('completed_focus_items').default([]).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('weekly_checkins_user_year_idx').on(table.userId, table.year),
    uniqueIndex('weekly_checkins_user_week_uniq').on(table.userId, table.year, table.weekNumber),
    pgPolicy('weekly_checkins_user_isolation', {
      for: 'all',
      using: rlsUserIdExpr,
      withCheck: rlsUserIdExpr,
    }),
  ]
).enableRLS();

