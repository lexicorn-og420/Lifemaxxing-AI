import { db } from '../db/index.ts';
import { financialTransactions, importedFiles, normalizedEvents } from '../db/schema.ts';
import { sha256Hex } from './crypto.ts';
import {
  GEMINI_MODEL_ID,
  GEMINI_TRANSCRIBE_MODEL_ID,
  getAiClient,
  getAudioAiClient,
  parseJsonOutput,
  withGeminiRetry,
} from './geminiClient.ts';
import { indexMemoryChunks, type MemorySourceType } from './ragService.ts';

export type MultimodalSourceType =
  | 'scribble'
  | 'note'
  | 'voice_note'
  | 'call_recording'
  | 'invoice'
  | 'receipt'
  | 'screenshot';

interface StructuredExtraction {
  title: string;
  eventDate: string; // YYYY-MM-DD
  lane: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
  extractedText: string;
  summary: string;
  quote: string;
  entities: string[];
  amount?: number | null;
  currency?: string | null;
  vendor?: string | null;
  isIncome?: boolean;
}

const VALID_MULTIMODAL_TYPES = new Set<string>([
  'scribble',
  'note',
  'voice_note',
  'call_recording',
  'invoice',
  'receipt',
  'screenshot',
]);

export function isMultimodalSourceType(val: string): val is MultimodalSourceType {
  return VALID_MULTIMODAL_TYPES.has(val);
}

function normalizeDate(raw: string | undefined, fallbackYear: number): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();
  const today = new Date().toISOString().slice(0, 10);
  return today.startsWith(`${fallbackYear}-`) ? today : `${fallbackYear}-06-15`;
}

function normalizeLane(raw: string | undefined, sourceType: MultimodalSourceType): 'Money' | 'Work' | 'Public' | 'Life' | 'Self' {
  const allowed = ['Money', 'Work', 'Public', 'Life', 'Self'];
  if (raw && allowed.includes(raw)) return raw as 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
  if (sourceType === 'invoice' || sourceType === 'receipt') return 'Money';
  if (sourceType === 'call_recording') return 'Work';
  return 'Self';
}

function inferMimeType(fileName: string, providedMime: string, sourceType: MultimodalSourceType): string {
  const lower = fileName.toLowerCase();
  if (providedMime && providedMime !== 'application/octet-stream') return providedMime;
  if (sourceType === 'voice_note' || sourceType === 'call_recording') {
    if (lower.endsWith('.wav')) return 'audio/wav';
    if (lower.endsWith('.m4a')) return 'audio/mp4';
    if (lower.endsWith('.webm')) return 'audio/webm';
    if (lower.endsWith('.ogg')) return 'audio/ogg';
    return 'audio/mp3';
  }
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

/**
 * Extract-and-discard multimodal pipeline:
 * Raw audio & image buffers are processed strictly in memory via Gemini and NEVER persisted to PostgreSQL.
 * Only extracted text, structured metadata, and 768-dim vector embeddings are saved.
 */
export async function ingestMultimodalItem(params: {
  userId: number;
  year: number;
  sourceType: MultimodalSourceType;
  fileName?: string;
  mimeType?: string;
  buffer?: Buffer;
  pastedText?: string;
  label?: string;
  eventDateOverride?: string;
  laneOverride?: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
  privacyClassification?: 'private' | 'public';
}) {
  const privacy = params.privacyClassification === 'public' ? 'public' : 'private';
  const safeName = (params.fileName || params.label || `${params.sourceType}_${Date.now()}`)
    .replace(/[^a-zA-Z0-9._\- ()]/g, '_')
    .slice(0, 120);
  const effectiveMime = params.buffer
    ? inferMimeType(safeName, params.mimeType || '', params.sourceType)
    : 'text/plain';
  const byteSize = params.buffer ? params.buffer.length : Buffer.byteLength(params.pastedText || '', 'utf8');
  const hash = sha256Hex(params.buffer ? params.buffer : `${params.sourceType}:${params.pastedText || ''}`);

  let rawExtractedText = (params.pastedText || '').trim();
  const isAudio =
    params.sourceType === 'voice_note' ||
    params.sourceType === 'call_recording' ||
    effectiveMime.startsWith('audio/');
  const isImageOrPdf =
    Boolean(params.buffer) &&
    (effectiveMime.startsWith('image/') || effectiveMime === 'application/pdf');

  // Step 1: Transcribe audio strictly in memory using gemini-3.5-transcribe (v1beta audioAi)
  if (params.buffer && isAudio) {
    const audioAi = getAudioAiClient();
    const b64 = params.buffer.toString('base64');
    const transcription = await withGeminiRetry(() =>
      audioAi.interactions.create({
        model: GEMINI_TRANSCRIBE_MODEL_ID,
        input: [
          {
            type: 'audio',
            data: b64,
            mime_type: effectiveMime,
          },
          {
            type: 'text',
            text:
              params.sourceType === 'call_recording'
                ? 'Transcribe this call recording accurately with clear speaker turns when audible.'
                : 'Transcribe this voice note accurately.',
          },
        ],
        store: false,
      })
    );
    rawExtractedText = [transcription.output_text || '', rawExtractedText].filter(Boolean).join('\n\n').trim();
    if (!rawExtractedText) {
      throw new Error('Could not detect intelligible speech in this recording.');
    }
  }

  // Step 2: Run structured multimodal OCR/extraction via gemini-4-hydrogen (store: false)
  const ai = getAiClient();
  const promptText = `You are a careful personal archivist extracting structured diary memory from a user's ${params.sourceType.replace('_', ' ')}.
Analyze strictly what is visible or written below — never invent facts or numbers.
Return ONLY valid JSON matching:
{
  "title": "short 4-9 word title",
  "eventDate": "YYYY-MM-DD (best guess from content or ${params.year}-06-15)",
  "lane": "Money | Work | Public | Life | Self",
  "extractedText": "full faithful OCR/transcript/clean text extracted from the source",
  "summary": "concise 1-2 sentence synthesis of what happened or matters",
  "quote": "most revealing short quote or key line (under 220 chars)",
  "entities": ["up to 6 key people, vendors, topics, or goals"],
  "amount": null or positive number (ONLY for invoices/receipts),
  "currency": "INR" or currency code seen (or null),
  "vendor": "merchant/payer name" or null,
  "isIncome": false (true only if incoming payment/invoice issued to client)
}
${rawExtractedText ? `\nSource text / transcript:\n${rawExtractedText.slice(0, 12000)}` : ''}`;

  const inputParts: Array<{ type: string; text?: string; data?: string; mime_type?: string }> = [];
  if (params.buffer && isImageOrPdf) {
    inputParts.push({
      type: effectiveMime === 'application/pdf' ? 'document' : 'image',
      data: params.buffer.toString('base64'),
      mime_type: effectiveMime,
    });
  }
  inputParts.push({ type: 'text', text: promptText });

  const interaction = await withGeminiRetry(() =>
    ai.interactions.create({
      model: GEMINI_MODEL_ID,
      input: inputParts as Parameters<typeof ai.interactions.create>[0]['input'],
      response_format: { type: 'text', mime_type: 'application/json' },
      store: false,
    })
  );

  const parsed = parseJsonOutput<StructuredExtraction>(interaction.output_text);
  const eventDate = params.eventDateOverride
    ? normalizeDate(params.eventDateOverride, params.year)
    : normalizeDate(parsed.eventDate, params.year);
  const lane = params.laneOverride || normalizeLane(parsed.lane, params.sourceType);
  const extractedText = (parsed.extractedText || rawExtractedText || parsed.summary || '').trim();
  const title = (parsed.title || params.label || safeName).slice(0, 96);
  const summary = (parsed.summary || extractedText.slice(0, 260)).slice(0, 500);
  const quote = (parsed.quote || extractedText.slice(0, 220)).slice(0, 260);

  // Step 3: Persist metadata-only imported_files row (NO rawPayloadBase64 stored!)
  const category =
    params.sourceType === 'invoice' || params.sourceType === 'receipt'
      ? 'financial'
      : params.sourceType === 'call_recording'
      ? 'professional'
      : 'personal';

  const [fileRow] = await db
    .insert(importedFiles)
    .values({
      userId: params.userId,
      category,
      lane,
      sourcePlatform: params.sourceType,
      fileName: safeName,
      mimeType: effectiveMime,
      fileSizeBytes: byteSize,
      sha256Hash: hash,
      status: 'completed',
      recordCount: 1,
      dateRangeStart: eventDate,
      dateRangeEnd: eventDate,
      privacyClassification: privacy,
      previewExcerpt: extractedText.slice(0, 320),
      rawPayloadBase64: null, // Explicitly discarded after extraction
      extractedSummary: {
        sourceType: params.sourceType,
        summary,
        entities: Array.isArray(parsed.entities) ? parsed.entities.slice(0, 8) : [],
        vendor: parsed.vendor ?? null,
        amount: parsed.amount ?? null,
        currency: parsed.currency ?? null,
        rawMediaDiscarded: true,
      },
      processedAt: new Date(),
    })
    .returning();

  // Step 4: Persist normalized_event linking directly to the extracted quote
  const sourceRecordId = `mm:${fileRow.id}`;
  const eventUid = sha256Hex(`${params.userId}:${params.sourceType}:${hash}:${Date.now()}`).slice(0, 32);
  const eventType =
    params.sourceType === 'invoice' || params.sourceType === 'receipt'
      ? 'transaction'
      : 'journal_entry';

  const [eventRow] = await db
    .insert(normalizedEvents)
    .values({
      eventUid,
      userId: params.userId,
      mode: 'individual',
      sourcePlatform: params.sourceType,
      sourceRecordId,
      originType: 'imported',
      eventType,
      category: lane,
      eventDate,
      eventTimestamp: eventDate,
      title,
      description: summary,
      metadata: {
        fileId: fileRow.id,
        sourceType: params.sourceType,
        entities: Array.isArray(parsed.entities) ? parsed.entities.slice(0, 8) : [],
        vendor: parsed.vendor ?? null,
        amount: parsed.amount ?? null,
        currency: parsed.currency ?? null,
        extractedCharCount: extractedText.length,
        rawMediaDiscarded: true,
      },
      evidenceRef: `${params.sourceType.replace('_', ' ')} · ${safeName}`,
      evidenceQuote: quote,
      confidence: isAudio || isImageOrPdf ? 'inferred' : 'verified',
      impact: params.sourceType === 'call_recording' || params.sourceType === 'invoice' ? 3 : 2,
      privacyClassification: privacy,
      verificationStatus: 'verified',
    })
    .returning();

  // Step 5: If invoice/receipt with numeric amount, also insert financial_transactions row
  let transactionCreated = false;
  if (
    (params.sourceType === 'invoice' || params.sourceType === 'receipt') &&
    typeof parsed.amount === 'number' &&
    Number.isFinite(parsed.amount) &&
    parsed.amount > 0
  ) {
    const absAmt = Math.abs(parsed.amount);
    const signed = parsed.isIncome ? absAmt : -absAmt;
    await db.insert(financialTransactions).values({
      userId: params.userId,
      fileId: fileRow.id,
      txDate: eventDate,
      description: (parsed.vendor ? `${parsed.vendor} — ${title}` : title).slice(0, 180),
      debit: parsed.isIncome ? null : absAmt.toFixed(2),
      credit: parsed.isIncome ? absAmt.toFixed(2) : null,
      amount: signed.toFixed(2),
      currency: (parsed.currency || 'INR').slice(0, 8),
      category: parsed.isIncome ? 'Income' : params.sourceType === 'invoice' ? 'Business expenses' : 'Other',
      needsReview: true,
      confidence: '0.78',
      sourceFilename: safeName,
      sourceLocationRef: `${params.sourceType} OCR`,
      dedupKey: sha256Hex(`${params.userId}:${eventDate}:${signed.toFixed(2)}:${safeName}`).slice(0, 32),
      privacyClassification: privacy,
    });
    transactionCreated = true;
  }

  // Step 6: Chunk & embed extracted text into pgvector memory_chunks
  const ragRes = await indexMemoryChunks({
    userId: params.userId,
    sourceTable: 'normalized_events',
    sourceId: String(eventRow.id),
    sourceType: params.sourceType as MemorySourceType,
    sourceLabel: safeName,
    eventDate,
    lane,
    privacyClassification: privacy,
    text: `${title}\n${summary}\n${extractedText}`,
    metadata: {
      fileId: fileRow.id,
      eventId: eventRow.id,
      sourceType: params.sourceType,
      entities: Array.isArray(parsed.entities) ? parsed.entities.slice(0, 8) : [],
      amount: parsed.amount ?? null,
      currency: parsed.currency ?? null,
      vendor: parsed.vendor ?? null,
      rawMediaDiscarded: true,
    },
  });

  return {
    fileId: fileRow.id,
    eventId: eventRow.id,
    sourceType: params.sourceType,
    title,
    eventDate,
    lane,
    summary,
    quote,
    extractedText: extractedText.slice(0, 2000),
    entities: Array.isArray(parsed.entities) ? parsed.entities.slice(0, 8) : [],
    amount: parsed.amount ?? null,
    currency: parsed.currency ?? null,
    vendor: parsed.vendor ?? null,
    chunksIndexed: ragRes.indexed,
    transactionCreated,
    rawMediaDiscarded: true,
  };
}
