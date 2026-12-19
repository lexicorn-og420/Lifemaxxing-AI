import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { memoryChunks, normalizedEvents } from '../db/schema.ts';
import { embedText } from './geminiClient.ts';

export type MemorySourceType =
  | 'scribble'
  | 'note'
  | 'voice_note'
  | 'call_recording'
  | 'invoice'
  | 'receipt'
  | 'screenshot'
  | 'financial'
  | 'social'
  | 'google_drive'
  | 'google_tasks'
  | 'google_calendar'
  | 'google_photos'
  | 'gmail'
  | 'checkin'
  | 'event';

export interface RetrievedMemoryChunk {
  id: number;
  sourceTable: string;
  sourceId: string;
  sourceType: string;
  sourceLabel: string;
  eventDate: string;
  lane: string;
  privacyClassification: string;
  content: string;
  metadataJson: Record<string, unknown>;
  similarity: number;
}

const CHUNK_SIZE = 900;
const CHUNK_OVERLAP = 160;

export function chunkText(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= CHUNK_SIZE) return [normalized];

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length && chunks.length < 16) {
    let end = Math.min(normalized.length, start + CHUNK_SIZE);
    if (end < normalized.length) {
      const lastBreak = Math.max(
        normalized.lastIndexOf('\n', end),
        normalized.lastIndexOf('. ', end),
        normalized.lastIndexOf(' ', end)
      );
      if (lastBreak > start + 240) {
        end = lastBreak + 1;
      }
    }
    const piece = normalized.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

function toVectorLiteral(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? n.toFixed(6) : '0')).join(',')}]`;
}

export async function indexMemoryChunks(params: {
  userId: number;
  sourceTable: string;
  sourceId: string;
  sourceType: MemorySourceType;
  sourceLabel: string;
  eventDate: string;
  lane: string;
  privacyClassification?: 'private' | 'public';
  text: string;
  metadata?: Record<string, unknown>;
}): Promise<{ indexed: number }> {
  const pieces = chunkText(params.text);
  if (pieces.length === 0) return { indexed: 0 };

  // Remove old chunks for this exact source so re-indexing stays idempotent
  await db
    .delete(memoryChunks)
    .where(
      and(
        eq(memoryChunks.userId, params.userId),
        eq(memoryChunks.sourceTable, params.sourceTable),
        eq(memoryChunks.sourceId, params.sourceId)
      )
    );

  let indexed = 0;
  for (let i = 0; i < pieces.length; i++) {
    const content = pieces[i];
    const vector = await embedText(
      `${params.sourceLabel} (${params.sourceType}, ${params.lane}, ${params.eventDate}): ${content}`
    );
    await db.insert(memoryChunks).values({
      userId: params.userId,
      sourceTable: params.sourceTable,
      sourceId: params.sourceId,
      sourceType: params.sourceType,
      sourceLabel: params.sourceLabel.slice(0, 140),
      eventDate: params.eventDate,
      lane: params.lane,
      privacyClassification: params.privacyClassification ?? 'private',
      chunkIndex: i,
      content,
      metadataJson: params.metadata ?? {},
      embedding: vector,
    });
    indexed++;
  }
  return { indexed };
}

/**
 * Safely embed text in the background without crashing non-AI import routes when rate-limited.
 */
export async function tryIndexMemoryChunks(
  params: Parameters<typeof indexMemoryChunks>[0]
): Promise<boolean> {
  try {
    await indexMemoryChunks(params);
    return true;
  } catch (err) {
    console.warn('Background RAG indexing skipped:', err instanceof Error ? err.message : err);
    return false;
  }
}

export async function searchMemoryChunks(params: {
  userId: number;
  query: string;
  limit?: number;
  year?: number;
  lane?: string;
  includePrivate?: boolean;
}): Promise<RetrievedMemoryChunk[]> {
  const trimmed = params.query.trim();
  if (!trimmed) return [];

  const limit = Math.min(20, Math.max(1, params.limit ?? 8));
  const queryVec = await embedText(trimmed);
  const literal = toVectorLiteral(queryVec);

  const conditions = [eq(memoryChunks.userId, params.userId)];
  if (params.lane && params.lane !== 'All') {
    conditions.push(eq(memoryChunks.lane, params.lane));
  }
  if (params.includePrivate === false) {
    conditions.push(eq(memoryChunks.privacyClassification, 'public'));
  }
  if (params.year) {
    conditions.push(sql`${memoryChunks.eventDate} LIKE ${`${params.year}-%`}`);
  }

  const distExpr = sql<number>`(${memoryChunks.embedding} <=> ${literal}::vector)`;

  const rows = await db
    .select({
      id: memoryChunks.id,
      sourceTable: memoryChunks.sourceTable,
      sourceId: memoryChunks.sourceId,
      sourceType: memoryChunks.sourceType,
      sourceLabel: memoryChunks.sourceLabel,
      eventDate: memoryChunks.eventDate,
      lane: memoryChunks.lane,
      privacyClassification: memoryChunks.privacyClassification,
      content: memoryChunks.content,
      metadataJson: memoryChunks.metadataJson,
      distance: distExpr,
    })
    .from(memoryChunks)
    .where(and(...conditions))
    .orderBy(distExpr)
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    sourceTable: r.sourceTable,
    sourceId: r.sourceId,
    sourceType: r.sourceType,
    sourceLabel: r.sourceLabel,
    eventDate: r.eventDate,
    lane: r.lane,
    privacyClassification: r.privacyClassification,
    content: r.content,
    metadataJson: (r.metadataJson as Record<string, unknown>) || {},
    similarity: Number(Math.max(0, 1 - Number(r.distance || 0)).toFixed(3)),
  }));
}

export async function getRagStats(userId: number) {
  const [totalRows, byTypeRows, byLaneRows, eventCountRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(memoryChunks)
      .where(eq(memoryChunks.userId, userId)),
    db
      .select({
        sourceType: memoryChunks.sourceType,
        count: sql<number>`count(*)::int`,
      })
      .from(memoryChunks)
      .where(eq(memoryChunks.userId, userId))
      .groupBy(memoryChunks.sourceType),
    db
      .select({
        lane: memoryChunks.lane,
        count: sql<number>`count(*)::int`,
      })
      .from(memoryChunks)
      .where(eq(memoryChunks.userId, userId))
      .groupBy(memoryChunks.lane),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(normalizedEvents)
      .where(eq(normalizedEvents.userId, userId)),
  ]);

  const recent = await db
    .select({
      id: memoryChunks.id,
      sourceType: memoryChunks.sourceType,
      sourceLabel: memoryChunks.sourceLabel,
      eventDate: memoryChunks.eventDate,
      lane: memoryChunks.lane,
      privacyClassification: memoryChunks.privacyClassification,
      content: memoryChunks.content,
      createdAt: memoryChunks.createdAt,
    })
    .from(memoryChunks)
    .where(eq(memoryChunks.userId, userId))
    .orderBy(desc(memoryChunks.createdAt))
    .limit(8);

  return {
    totalChunks: totalRows[0]?.count ?? 0,
    totalEvents: eventCountRows[0]?.count ?? 0,
    bySourceType: byTypeRows.reduce<Record<string, number>>((acc, r) => {
      acc[r.sourceType] = r.count;
      return acc;
    }, {}),
    byLane: byLaneRows.reduce<Record<string, number>>((acc, r) => {
      acc[r.lane] = r.count;
      return acc;
    }, {}),
    recentChunks: recent.map((c) => ({
      ...c,
      preview: c.content.slice(0, 180),
      createdAt: c.createdAt.toISOString(),
    })),
  };
}

export async function clearUserMemoryChunks(userId: number): Promise<{ deleted: number }> {
  const deleted = await db
    .delete(memoryChunks)
    .where(eq(memoryChunks.userId, userId))
    .returning({ id: memoryChunks.id });
  return { deleted: deleted.length };
}

export async function deleteMemoryChunksBySource(params: {
  userId: number;
  sourceTable: string;
  sourceId: string;
}) {
  await db
    .delete(memoryChunks)
    .where(
      and(
        eq(memoryChunks.userId, params.userId),
        eq(memoryChunks.sourceTable, params.sourceTable),
        eq(memoryChunks.sourceId, params.sourceId)
      )
    );
}

export async function backfillEventsToRag(userId: number, year: number, maxItems = 35): Promise<{ indexed: number; skipped: number }> {
  const events = await db
    .select()
    .from(normalizedEvents)
    .where(eq(normalizedEvents.userId, userId))
    .orderBy(desc(normalizedEvents.eventDate))
    .limit(maxItems);

  const existing = await db
    .select({ sourceId: memoryChunks.sourceId })
    .from(memoryChunks)
    .where(and(eq(memoryChunks.userId, userId), eq(memoryChunks.sourceTable, 'normalized_events')));
  const existingSet = new Set(existing.map((r) => r.sourceId));

  let indexed = 0;
  let skipped = 0;
  for (const ev of events) {
    if (!ev.eventDate.startsWith(`${year}-`) || existingSet.has(String(ev.id))) {
      skipped++;
      continue;
    }
    const text = `${ev.title}. ${ev.description} ${ev.evidenceQuote ? `Evidence: ${ev.evidenceQuote}` : ''}`;
    const sourceType: MemorySourceType =
      ev.sourcePlatform === 'google_drive'
        ? 'google_drive'
        : ev.sourcePlatform === 'google_tasks'
        ? 'google_tasks'
        : ev.sourcePlatform === 'google_calendar'
        ? 'google_calendar'
        : ev.sourcePlatform === 'google_photos'
        ? 'google_photos'
        : ev.sourcePlatform === 'gmail'
        ? 'gmail'
        : ev.eventType === 'transaction'
        ? 'financial'
        : ['linkedin', 'instagram', 'facebook', 'youtube', 'threads', 'x'].includes(ev.sourcePlatform)
        ? 'social'
        : 'event';

    const ok = await tryIndexMemoryChunks({
      userId,
      sourceTable: 'normalized_events',
      sourceId: String(ev.id),
      sourceType,
      sourceLabel: ev.evidenceRef || ev.title,
      eventDate: ev.eventDate,
      lane: ['Money', 'Work', 'Public', 'Life', 'Self'].includes(ev.category) ? ev.category : 'Work',
      privacyClassification: ev.privacyClassification === 'public' ? 'public' : 'private',
      text,
      metadata: { eventUid: ev.eventUid, sourcePlatform: ev.sourcePlatform },
    });
    if (ok) indexed++;
    else skipped++;
  }
  return { indexed, skipped };
}
