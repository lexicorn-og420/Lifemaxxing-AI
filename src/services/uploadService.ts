import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  financialTransactions,
  importedFiles,
  normalizedEvents,
  socialPosts,
} from '../db/schema.ts';
import { sha256Hex } from './crypto.ts';
import {
  classifyTransaction,
  normalizeDate,
  parseNumericAmount,
  type RawParsedTransaction,
} from './financialService.ts';
import { GEMINI_MODEL_ID, getAiClient, parseJsonOutput } from './geminiClient.ts';

export type ImportCategory = 'financial' | 'social' | 'professional' | 'personal';

export interface UploadMetadataOptions {
  userId: number;
  mode: 'individual' | 'team';
  year: number;
  category: ImportCategory;
  lane: string;
  sourcePlatform: string;
  privacyClassification: 'private' | 'public';
  parentArchiveName?: string;
}

export interface ProcessFileResult {
  fileId: number;
  fileName: string;
  status: 'completed' | 'partial' | 'failed' | 'duplicate';
  recordCount: number;
  transactionsInserted: number;
  eventsInserted: number;
  duplicatesSkipped: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  errorMessage?: string;
  childResults?: ProcessFileResult[];
}

function detectExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : '';
}

function parseCsvRows(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  // Find likely header row (first line with >= 2 columns)
  let headerIdx = 0;
  for (let i = 0; i < Math.min(8, lines.length); i++) {
    const cols = splitLine(lines[i]);
    if (cols.length >= 2) {
      headerIdx = i;
      break;
    }
  }

  const headers = splitLine(lines[headerIdx]).map((h, i) => h || `col_${i + 1}`);
  const rows: Record<string, string>[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.every((c) => !c)) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

function findColumnKey(headers: string[], patterns: RegExp[]): string | null {
  for (const re of patterns) {
    const match = headers.find((h) => re.test(h.toLowerCase().trim()));
    if (match) return match;
  }
  return null;
}

function extractTransactionsFromTabular(
  headers: string[],
  rows: Record<string, string>[],
  year: number,
  sourcePrefix: string
): RawParsedTransaction[] {
  const dateKey = findColumnKey(headers, [/date/, /time/, /txn.*dt/, /value.*dt/]);
  const descKey = findColumnKey(headers, [/desc/, /narration/, /particular/, /merchant/, /memo/, /detail/, /note/, /name/]);
  const debitKey = findColumnKey(headers, [/debit/, /withdraw/, /\bdr\b/, /outflow/]);
  const creditKey = findColumnKey(headers, [/credit/, /deposit/, /\bcr\b/, /inflow/]);
  const amountKey = findColumnKey(headers, [/amount/, /amt/, /value/, /total/]);
  const refKey = findColumnKey(headers, [/ref/, /utr/, /chq/, /cheque/, /txn.*id/, /transaction.*id/]);
  const balKey = findColumnKey(headers, [/bal/, /closing/]);
  const accKey = findColumnKey(headers, [/account/, /card/, /acct/]);
  const currKey = findColumnKey(headers, [/curr/, /ccy/]);

  if (!dateKey && !descKey) return [];

  const parsed: RawParsedTransaction[] = [];
  rows.forEach((row, idx) => {
    const rawDesc = (descKey ? row[descKey] : '') || Object.values(row).slice(0, 2).join(' ');
    if (!rawDesc.trim()) return;

    const debit = debitKey ? parseNumericAmount(row[debitKey]) : null;
    const credit = creditKey ? parseNumericAmount(row[creditKey]) : null;
    const singleAmt = amountKey ? parseNumericAmount(row[amountKey]) : null;

    let signedAmount = 0;
    if (debit !== null && debit > 0 && (credit === null || credit === 0)) {
      signedAmount = -Math.abs(debit);
    } else if (credit !== null && credit > 0 && (debit === null || debit === 0)) {
      signedAmount = Math.abs(credit);
    } else if (singleAmt !== null) {
      signedAmount = singleAmt;
    } else {
      return;
    }

    const txDate = normalizeDate(dateKey ? row[dateKey] : '', year);
    parsed.push({
      txDate,
      description: rawDesc.trim(),
      debit: debit !== null ? Math.abs(debit) : signedAmount < 0 ? Math.abs(signedAmount) : null,
      credit: credit !== null ? Math.abs(credit) : signedAmount > 0 ? Math.abs(signedAmount) : null,
      amount: signedAmount,
      currency: (currKey && row[currKey]) || (/[₹]|inr/i.test(JSON.stringify(row)) ? 'INR' : 'USD'),
      accountMasked: accKey ? row[accKey] : null,
      txReference: refKey ? row[refKey] : null,
      balance: balKey ? parseNumericAmount(row[balKey]) : null,
      sourceLocationRef: `${sourcePrefix}Row ${idx + 2}`,
    });
  });

  return parsed;
}

async function extractWithGeminiMultimodal(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  category: ImportCategory;
  year: number;
}): Promise<{
  transactions: RawParsedTransaction[];
  events: {
    eventDate: string;
    title: string;
    description: string;
    evidenceQuote: string;
    locationRef: string;
    eventType: string;
  }[];
  summaryText: string;
}> {
  const ai = getAiClient();
  const base64Data = params.buffer.toString('base64');

  const isFinancial = params.category === 'financial';
  const schema = {
    type: 'object',
    properties: {
      summaryText: { type: 'string' },
      transactions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            txDate: { type: 'string', description: 'YYYY-MM-DD' },
            description: { type: 'string' },
            debit: { type: 'number' },
            credit: { type: 'number' },
            amount: { type: 'number', description: 'Signed: positive for credit/income, negative for debit/expense' },
            currency: { type: 'string' },
            accountMasked: { type: 'string' },
            txReference: { type: 'string' },
            balance: { type: 'number' },
            suggestedCategory: { type: 'string' },
            sourceLocationRef: { type: 'string', description: 'e.g. Page 1 or Receipt Header' },
          },
          required: ['txDate', 'description', 'amount', 'sourceLocationRef'],
        },
      },
      events: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            eventDate: { type: 'string', description: 'YYYY-MM-DD' },
            title: { type: 'string' },
            description: { type: 'string' },
            evidenceQuote: { type: 'string' },
            locationRef: { type: 'string' },
            eventType: { type: 'string' },
          },
          required: ['eventDate', 'title', 'description', 'evidenceQuote', 'locationRef', 'eventType'],
        },
      },
    },
    required: ['summaryText', 'transactions', 'events'],
  };

  const docBlockType = params.mimeType === 'application/pdf' ? 'document' : 'image';

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL_ID,
    system_instruction: `You are a forensic document extraction engine for Lifemaxxing AI.
Extract EVERY visible transaction (for bank/card/UPI/investment statements, invoices, or receipts) and/or dated milestone events.
Never invent numbers, dates, or descriptions. Use exact text from the document/image and preserve page numbers in sourceLocationRef. Default year context: ${params.year}. Category hint: ${params.category}.`,
    input: [
      {
        type: docBlockType,
        mime_type: params.mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: isFinancial
          ? `Extract all financial transactions, account identifiers (masked to last 4 digits), references, balances, currencies, and totals from "${params.fileName}". Also capture any key milestone events.`
          : `Extract all dated events, milestones, decisions, captions, or key metrics from "${params.fileName}". If it contains receipts or invoices, also extract transactions.`,
      },
    ],
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const parsed = parseJsonOutput<{
    summaryText: string;
    transactions: RawParsedTransaction[];
    events: {
      eventDate: string;
      title: string;
      description: string;
      evidenceQuote: string;
      locationRef: string;
      eventType: string;
    }[];
  }>(interaction.output_text);

  return {
    summaryText: parsed.summaryText || '',
    transactions: (parsed.transactions || []).map((t) => ({
      ...t,
      txDate: normalizeDate(t.txDate, params.year),
      amount: Number(t.amount) || 0,
    })),
    events: (parsed.events || []).map((e) => ({
      ...e,
      eventDate: normalizeDate(e.eventDate, params.year),
    })),
  };
}

function parseIcsEvents(text: string, fileName: string, year: number) {
  const events: {
    eventDate: string;
    title: string;
    description: string;
    evidenceQuote: string;
    locationRef: string;
    eventType: string;
  }[] = [];

  const blocks = text.split('BEGIN:VEVENT');
  blocks.slice(1).forEach((block, idx) => {
    const dt = block.match(/DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/);
    const sum = block.match(/SUMMARY:(.+)/);
    const desc = block.match(/DESCRIPTION:(.+)/);
    if (!sum) return;
    const eventDate = dt ? `${dt[1]}-${dt[2]}-${dt[3]}` : `${year}-01-01`;
    const title = sum[1].trim().slice(0, 120);
    const details = desc ? desc[1].replace(/\\n/g, ' ').trim().slice(0, 300) : '';
    events.push({
      eventDate,
      title,
      description: details || `Calendar event: ${title}`,
      evidenceQuote: `${eventDate} — ${title}`,
      locationRef: `${fileName} · Event #${idx + 1}`,
      eventType: 'calendar_event',
    });
  });
  return events;
}

function extractTextDatedEvents(text: string, fileName: string, year: number) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 6);
  const events: {
    eventDate: string;
    title: string;
    description: string;
    evidenceQuote: string;
    locationRef: string;
    eventType: string;
  }[] = [];

  lines.forEach((line, idx) => {
    const iso = line.match(/(\d{4}-\d{2}-\d{2})/);
    const dmy = line.match(/(\d{1,2}[/-]\d{1,2}[/-]\d{4})/);
    if (!iso && !dmy && lines.length > 25) return;
    const dateStr = iso ? iso[1] : dmy ? normalizeDate(dmy[1], year) : `${year}-01-01`;
    const cleaned = line
      .replace(/^\d{4}-\d{2}-\d{2}[\s|:,.-]*/, '')
      .replace(/^\d{1,2}[/-]\d{1,2}[/-]\d{4}[\s|:,.-]*/, '')
      .trim();
    if (!cleaned) return;
    events.push({
      eventDate: dateStr,
      title: cleaned.slice(0, 80),
      description: cleaned.slice(0, 400),
      evidenceQuote: line.slice(0, 260),
      locationRef: `${fileName} · Line ${idx + 1}`,
      eventType: 'document',
    });
  });
  return events.slice(0, 120);
}

async function persistEventsAndTransactions(params: {
  fileId: number;
  fileName: string;
  opts: UploadMetadataOptions;
  transactions: RawParsedTransaction[];
  events: {
    eventDate: string;
    title: string;
    description: string;
    evidenceQuote: string;
    locationRef: string;
    eventType: string;
    platformPostId?: string;
    publicUrl?: string;
    hashtags?: string[];
  }[];
}) {
  let txInserted = 0;
  let dupSkipped = 0;
  let eventsInserted = 0;
  const allDates: string[] = [];

  // Load existing dedup keys for this user
  const existingTx = await db
    .select({ dedupKey: financialTransactions.dedupKey })
    .from(financialTransactions)
    .where(eq(financialTransactions.userId, params.opts.userId));
  const seenKeys = new Set(existingTx.map((r) => r.dedupKey));

  for (const rawTx of params.transactions) {
    const classified = classifyTransaction(rawTx);
    const isDuplicate = seenKeys.has(classified.dedupKey);
    if (isDuplicate) {
      dupSkipped++;
    } else {
      seenKeys.add(classified.dedupKey);
      txInserted++;
    }

    await db.insert(financialTransactions).values({
      userId: params.opts.userId,
      fileId: params.fileId,
      txDate: classified.txDate,
      description: classified.description,
      debit: classified.debit != null ? classified.debit.toFixed(2) : null,
      credit: classified.credit != null ? classified.credit.toFixed(2) : null,
      amount: classified.amount.toFixed(2),
      currency: classified.currency || 'INR',
      accountMasked: classified.accountMasked ?? null,
      txReference: classified.txReference ?? null,
      balance: classified.balance != null ? classified.balance.toFixed(2) : null,
      category: classified.category,
      isTransfer: classified.isTransfer,
      isDuplicate,
      needsReview: isDuplicate ? false : classified.needsReview,
      userConfirmed: false,
      confidence: classified.confidence.toFixed(2),
      sourceFilename: params.fileName,
      sourceLocationRef: classified.sourceLocationRef,
      dedupKey: classified.dedupKey,
      privacyClassification: params.opts.privacyClassification,
    });

    if (!isDuplicate) {
      allDates.push(classified.txDate);
      const eventUid = sha256Hex(`${params.opts.userId}:fin:${classified.dedupKey}`).slice(0, 32);
      const lane = params.opts.mode === 'team' ? 'Revenue' : 'Money';
      await db
        .insert(normalizedEvents)
        .values({
          eventUid,
          userId: params.opts.userId,
          mode: params.opts.mode,
          sourcePlatform: params.opts.sourcePlatform,
          sourceRecordId: classified.dedupKey.slice(0, 40),
          originType: 'imported',
          eventType: 'transaction',
          category: lane,
          eventDate: classified.txDate,
          title: classified.description.slice(0, 72),
          description: `${classified.category} · ${classified.amount >= 0 ? '+' : ''}${classified.amount.toFixed(2)} ${classified.currency || 'INR'}${classified.isTransfer ? ' (Transfer excluded from totals)' : ''}`,
          metadata: {
            amount: classified.amount,
            currency: classified.currency || 'INR',
            category: classified.category,
            isTransfer: classified.isTransfer,
            fileId: params.fileId,
          },
          evidenceRef: `${params.fileName} · ${classified.sourceLocationRef}`,
          evidenceQuote: `${classified.txDate} | ${classified.description} | ${classified.amount.toFixed(2)}`,
          confidence: 'verified',
          impact: Math.abs(classified.amount) >= 25000 ? 4 : Math.abs(classified.amount) >= 5000 ? 3 : 2,
          privacyClassification: params.opts.privacyClassification,
          verificationStatus: classified.needsReview ? 'pending_review' : 'verified',
        })
        .onConflictDoNothing();
      eventsInserted++;
    }
  }

  for (const ev of params.events) {
    allDates.push(ev.eventDate);
    const sourceRecordId =
      ev.platformPostId ||
      sha256Hex(`${params.fileName}:${ev.eventDate}:${ev.title}:${ev.locationRef}`).slice(0, 40);
    const eventUid = sha256Hex(`${params.opts.userId}:${params.opts.sourcePlatform}:${sourceRecordId}`).slice(0, 32);

    if (params.opts.category === 'social' && ev.platformPostId) {
      await db
        .insert(socialPosts)
        .values({
          userId: params.opts.userId,
          platform: params.opts.sourcePlatform,
          platformPostId: ev.platformPostId,
          originType: 'imported',
          contentType: ev.eventType || 'post',
          caption: ev.description,
          publishedAt: ev.eventDate,
          publicUrl: ev.publicUrl ?? null,
          hashtags: ev.hashtags ?? [],
          rawPayload: { fileName: params.fileName, locationRef: ev.locationRef },
        })
        .onConflictDoNothing();
    }

    await db
      .insert(normalizedEvents)
      .values({
        eventUid,
        userId: params.opts.userId,
        mode: params.opts.mode,
        sourcePlatform: params.opts.sourcePlatform,
        sourceRecordId,
        originType: 'imported',
        eventType: ev.eventType || 'milestone',
        category: params.opts.lane,
        eventDate: ev.eventDate,
        title: ev.title.slice(0, 96),
        description: ev.description.slice(0, 800),
        metadata: { fileId: params.fileId, fileName: params.fileName },
        evidenceRef: ev.locationRef,
        evidenceQuote: ev.evidenceQuote.slice(0, 350),
        confidence: 'verified',
        impact: 3,
        privacyClassification: params.opts.privacyClassification,
        verificationStatus: 'verified',
      })
      .onConflictDoNothing();
    eventsInserted++;
  }

  allDates.sort();
  return {
    txInserted,
    eventsInserted,
    dupSkipped,
    dateRangeStart: allDates[0] ?? null,
    dateRangeEnd: allDates[allDates.length - 1] ?? null,
  };
}

export async function processUploadedBuffer(
  fileName: string,
  mimeType: string,
  buffer: Buffer,
  opts: UploadMetadataOptions,
  forceRetryFileId?: number
): Promise<ProcessFileResult> {
  const ext = detectExtension(fileName);
  const hash = sha256Hex(buffer);

  // Check file-level duplicate (skip if retrying same record)
  if (!forceRetryFileId) {
    const existing = await db
      .select({ id: importedFiles.id, status: importedFiles.status })
      .from(importedFiles)
      .where(and(eq(importedFiles.userId, opts.userId), eq(importedFiles.sha256Hash, hash)));

    if (existing.length > 0 && existing[0].status === 'completed') {
      return {
        fileId: existing[0].id,
        fileName,
        status: 'duplicate',
        recordCount: 0,
        transactionsInserted: 0,
        eventsInserted: 0,
        duplicatesSkipped: 1,
        dateRangeStart: null,
        dateRangeEnd: null,
        errorMessage: 'Identical file was already imported and processed.',
      };
    }
  }

  // Handle ZIP expansion
  if (ext === 'zip' || mimeType === 'application/zip') {
    const [zipRecord] = await db
      .insert(importedFiles)
      .values({
        userId: opts.userId,
        category: opts.category,
        lane: opts.lane,
        sourcePlatform: opts.sourcePlatform,
        fileName,
        mimeType: 'application/zip',
        fileSizeBytes: buffer.length,
        sha256Hash: hash,
        status: 'processing',
        privacyClassification: opts.privacyClassification,
      })
      .returning();

    try {
      const zip = await JSZip.loadAsync(buffer);
      const childResults: ProcessFileResult[] = [];
      const unsupportedFiles: string[] = [];

      for (const [entryPath, entry] of Object.entries(zip.files)) {
        if (entry.dir || entryPath.startsWith('__MACOSX') || entryPath.includes('/.')) continue;
        const innerExt = detectExtension(entryPath);
        if (!['csv', 'tsv', 'xlsx', 'xls', 'pdf', 'jpg', 'jpeg', 'png', 'txt', 'md', 'json', 'docx', 'ics', 'html'].includes(innerExt)) {
          unsupportedFiles.push(entryPath);
          continue;
        }
        const innerBuf = await entry.async('nodebuffer');
        const innerName = entryPath.split('/').pop() || entryPath;
        const innerMime =
          innerExt === 'pdf'
            ? 'application/pdf'
            : innerExt === 'png'
            ? 'image/png'
            : innerExt === 'jpg' || innerExt === 'jpeg'
            ? 'image/jpeg'
            : innerExt === 'json'
            ? 'application/json'
            : innerExt === 'csv'
            ? 'text/csv'
            : 'application/octet-stream';

        const childRes = await processUploadedBuffer(innerName, innerMime, innerBuf, {
          ...opts,
          parentArchiveName: fileName,
        });
        childResults.push(childRes);
      }

      const totalRecords = childResults.reduce((s, r) => s + r.recordCount, 0);
      const totalTx = childResults.reduce((s, r) => s + r.transactionsInserted, 0);
      const totalEvents = childResults.reduce((s, r) => s + r.eventsInserted, 0);
      const anyFailed = childResults.some((r) => r.status === 'failed');

      await db
        .update(importedFiles)
        .set({
          status: anyFailed || unsupportedFiles.length > 0 ? 'partial' : 'completed',
          recordCount: totalRecords,
          extractedSummary: {
            extractedFiles: childResults.length,
            unsupportedFiles,
          },
          processedAt: new Date(),
        })
        .where(eq(importedFiles.id, zipRecord.id));

      return {
        fileId: zipRecord.id,
        fileName,
        status: anyFailed || unsupportedFiles.length > 0 ? 'partial' : 'completed',
        recordCount: totalRecords,
        transactionsInserted: totalTx,
        eventsInserted: totalEvents,
        duplicatesSkipped: childResults.reduce((s, r) => s + r.duplicatesSkipped, 0),
        dateRangeStart: null,
        dateRangeEnd: null,
        errorMessage: unsupportedFiles.length
          ? `Skipped unsupported files inside archive: ${unsupportedFiles.slice(0, 5).join(', ')}`
          : undefined,
        childResults,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to extract ZIP archive.';
      await db
        .update(importedFiles)
        .set({ status: 'failed', errorMessage: msg, processedAt: new Date() })
        .where(eq(importedFiles.id, zipRecord.id));
      return {
        fileId: zipRecord.id,
        fileName,
        status: 'failed',
        recordCount: 0,
        transactionsInserted: 0,
        eventsInserted: 0,
        duplicatesSkipped: 0,
        dateRangeStart: null,
        dateRangeEnd: null,
        errorMessage: msg,
      };
    }
  }

  // Create or reuse importedFiles row (save small payload <= 2MB for Retry capability)
  const storeBase64 = buffer.length <= 2 * 1024 * 1024 ? buffer.toString('base64') : null;
  let fileId: number;
  if (forceRetryFileId) {
    fileId = forceRetryFileId;
    await db
      .update(importedFiles)
      .set({ status: 'processing', errorMessage: null })
      .where(eq(importedFiles.id, fileId));
  } else {
    const [inserted] = await db
      .insert(importedFiles)
      .values({
        userId: opts.userId,
        category: opts.category,
        lane: opts.lane,
        sourcePlatform: opts.sourcePlatform,
        fileName,
        mimeType: mimeType || 'application/octet-stream',
        fileSizeBytes: buffer.length,
        sha256Hash: hash,
        parentArchiveName: opts.parentArchiveName ?? null,
        status: 'processing',
        privacyClassification: opts.privacyClassification,
        rawPayloadBase64: storeBase64,
      })
      .returning();
    fileId = inserted.id;
  }

  try {
    let transactions: RawParsedTransaction[] = [];
    let events: {
      eventDate: string;
      title: string;
      description: string;
      evidenceQuote: string;
      locationRef: string;
      eventType: string;
      platformPostId?: string;
      publicUrl?: string;
      hashtags?: string[];
    }[] = [];
    let previewExcerpt = '';

    if (ext === 'csv' || ext === 'tsv') {
      const text = buffer.toString('utf8');
      previewExcerpt = text.slice(0, 600);
      const { headers, rows } = parseCsvRows(text);
      if (opts.category === 'financial' || findColumnKey(headers, [/debit/, /credit/, /amount/])) {
        transactions = extractTransactionsFromTabular(headers, rows, opts.year, `${fileName} · `);
      }
      if (transactions.length === 0) {
        events = rows.slice(0, 150).map((row, idx) => {
          const vals = Object.values(row).filter(Boolean);
          const dateKey = findColumnKey(headers, [/date/, /time/, /published/]);
          const titleKey = findColumnKey(headers, [/title/, /name/, /event/, /summary/, /caption/, /desc/]);
          const d = normalizeDate(dateKey ? row[dateKey] : '', opts.year);
          const title = (titleKey && row[titleKey]) || vals[0] || `Row ${idx + 2}`;
          return {
            eventDate: d,
            title: title.slice(0, 90),
            description: vals.join(' · ').slice(0, 400),
            evidenceQuote: vals.join(', ').slice(0, 240),
            locationRef: `${fileName} · Row ${idx + 2}`,
            eventType: opts.category === 'social' ? 'content_published' : 'document',
          };
        });
      }
    } else if (ext === 'xlsx' || ext === 'xls') {
      const wb = XLSX.read(buffer, { type: 'buffer' });
      const sheetName = wb.SheetNames[0];
      const sheet = wb.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      previewExcerpt = csv.slice(0, 600);
      const { headers, rows } = parseCsvRows(csv);
      transactions = extractTransactionsFromTabular(
        headers,
        rows,
        opts.year,
        `${fileName} (${sheetName}) · `
      );
      if (transactions.length === 0) {
        events = rows.slice(0, 150).map((row, idx) => {
          const vals = Object.values(row).filter(Boolean);
          const dateKey = findColumnKey(headers, [/date/, /time/]);
          return {
            eventDate: normalizeDate(dateKey ? row[dateKey] : '', opts.year),
            title: (vals[1] || vals[0] || `Row ${idx + 2}`).slice(0, 90),
            description: vals.join(' · ').slice(0, 400),
            evidenceQuote: vals.join(', ').slice(0, 240),
            locationRef: `${fileName} (${sheetName}) · Row ${idx + 2}`,
            eventType: 'document',
          };
        });
      }
    } else if (ext === 'docx') {
      const doc = await mammoth.extractRawText({ buffer });
      previewExcerpt = doc.value.slice(0, 600);
      events = extractTextDatedEvents(doc.value, fileName, opts.year);
    } else if (ext === 'ics') {
      const text = buffer.toString('utf8');
      previewExcerpt = text.slice(0, 600);
      events = parseIcsEvents(text, fileName, opts.year);
    } else if (ext === 'json') {
      const text = buffer.toString('utf8');
      previewExcerpt = text.slice(0, 600);
      const parsed = JSON.parse(text) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
        ? (Object.values(parsed).find((v) => Array.isArray(v)) as unknown[]) || [parsed]
        : [];

      list.slice(0, 200).forEach((item, idx) => {
        if (!item || typeof item !== 'object') return;
        const obj = item as Record<string, unknown>;
        const rawDate = String(
          obj.date ?? obj.timestamp ?? obj.published_at ?? obj.created_at ?? obj.txDate ?? ''
        );
        const tsNum = Number(rawDate);
        const eventDate =
          !Number.isNaN(tsNum) && tsNum > 1_000_000_000
            ? new Date(tsNum < 9_999_999_999 ? tsNum * 1000 : tsNum).toISOString().slice(0, 10)
            : normalizeDate(rawDate, opts.year);
        const title = String(
          obj.title ?? obj.caption ?? obj.text ?? obj.summary ?? obj.description ?? `Record #${idx + 1}`
        ).slice(0, 90);
        const description = String(
          obj.caption ?? obj.text ?? obj.description ?? obj.body ?? JSON.stringify(obj)
        ).slice(0, 500);
        events.push({
          eventDate,
          title,
          description,
          evidenceQuote: description.slice(0, 240),
          locationRef: `${fileName} · Item ${idx + 1}`,
          eventType: opts.category === 'social' ? 'content_published' : 'document',
          platformPostId: obj.id ? String(obj.id) : undefined,
          publicUrl: typeof obj.url === 'string' ? obj.url : typeof obj.permalink === 'string' ? obj.permalink : undefined,
        });
      });
    } else if (ext === 'pdf' || ext === 'jpg' || ext === 'jpeg' || ext === 'png') {
      const normalizedMime =
        ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : 'image/jpeg';
      const extracted = await extractWithGeminiMultimodal({
        buffer,
        mimeType: normalizedMime,
        fileName,
        category: opts.category,
        year: opts.year,
      });
      previewExcerpt = extracted.summaryText.slice(0, 600);
      transactions = extracted.transactions;
      events = extracted.events;
    } else if (ext === 'txt' || ext === 'md' || ext === 'html') {
      const raw = buffer.toString('utf8');
      const stripped = ext === 'html' ? raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : raw;
      previewExcerpt = stripped.slice(0, 600);
      events = extractTextDatedEvents(stripped, fileName, opts.year);
    } else {
      throw new Error(`Unsupported file extension: .${ext || 'unknown'}`);
    }

    const saved = await persistEventsAndTransactions({
      fileId,
      fileName,
      opts,
      transactions,
      events,
    });

    const totalRecords = saved.txInserted + saved.eventsInserted;
    await db
      .update(importedFiles)
      .set({
        status: totalRecords > 0 || saved.dupSkipped > 0 ? 'completed' : 'partial',
        recordCount: totalRecords,
        dateRangeStart: saved.dateRangeStart,
        dateRangeEnd: saved.dateRangeEnd,
        previewExcerpt,
        extractedSummary: {
          transactionsInserted: saved.txInserted,
          eventsInserted: saved.eventsInserted,
          duplicatesSkipped: saved.dupSkipped,
        },
        processedAt: new Date(),
      })
      .where(eq(importedFiles.id, fileId));

    return {
      fileId,
      fileName,
      status: totalRecords > 0 || saved.dupSkipped > 0 ? 'completed' : 'partial',
      recordCount: totalRecords,
      transactionsInserted: saved.txInserted,
      eventsInserted: saved.eventsInserted,
      duplicatesSkipped: saved.dupSkipped,
      dateRangeStart: saved.dateRangeStart,
      dateRangeEnd: saved.dateRangeEnd,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'File extraction failed.';
    await db
      .update(importedFiles)
      .set({ status: 'failed', errorMessage: msg, processedAt: new Date() })
      .where(eq(importedFiles.id, fileId));
    return {
      fileId,
      fileName,
      status: 'failed',
      recordCount: 0,
      transactionsInserted: 0,
      eventsInserted: 0,
      duplicatesSkipped: 0,
      dateRangeStart: null,
      dateRangeEnd: null,
      errorMessage: msg,
    };
  }
}
