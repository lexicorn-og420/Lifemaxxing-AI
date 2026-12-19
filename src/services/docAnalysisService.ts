import JSZip from 'jszip';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import { db } from '../db/index.ts';
import { importedFiles, normalizedEvents } from '../db/schema.ts';
import { sha256Hex } from './crypto.ts';
import {
  GEMINI_HELIUM_MODEL_ID,
  getAiClient,
  parseJsonOutput,
  withGeminiRetry,
} from './geminiClient.ts';
import { indexMemoryChunks } from './ragService.ts';

export interface AnalyzedDocumentResult {
  fileName: string;
  documentType: string;
  title: string;
  lane: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
  summary: string;
  keyPoints: string[];
  structuredItems: Array<{ label: string; value: string }>;
  answer: string;
  suggestedNextStep: string;
  wordCount: number;
  indexedToMemory: boolean;
  chunksIndexed: number;
  modelUsed: string;
}

const SUPPORTED_EXT_RE = /\.(pdf|docx|xlsx|xls|pptx|txt|md|csv)$/i;

export function isSupportedDocFile(fileName: string): boolean {
  return SUPPORTED_EXT_RE.test(fileName);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

async function extractPptxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slideKeys = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return na - nb;
    });

  const sections: string[] = [];
  for (const key of slideKeys.slice(0, 60)) {
    const xml = await zip.files[key].async('string');
    const runs = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
      decodeXmlEntities(m[1]).trim()
    );
    const slideText = runs.filter(Boolean).join(' ');
    if (slideText) {
      const slideNum = key.match(/slide(\d+)\.xml/i)?.[1] || '?';
      sections.push(`[Slide ${slideNum}] ${slideText}`);
    }
  }
  return sections.join('\n\n');
}

function extractXlsxText(buffer: Buffer): string {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const parts: string[] = [];
  for (const name of wb.SheetNames.slice(0, 8)) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false });
    if (csv.trim()) {
      parts.push(`[Sheet: ${name}]\n${csv.slice(0, 8000)}`);
    }
  }
  return parts.join('\n\n');
}

function detectDocumentType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF Document';
  if (lower.endsWith('.docx')) return 'Word Document';
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'Excel Spreadsheet';
  if (lower.endsWith('.pptx')) return 'PowerPoint Deck';
  if (lower.endsWith('.csv')) return 'CSV Table';
  return 'Text Document';
}

/**
 * Analyze PDF, DOCX, XLSX, PPTX, CSV, TXT, or MD files with gemini-helium.
 * Raw file buffers remain strictly in memory and are never persisted to PostgreSQL.
 */
export async function analyzeOfficeDocument(params: {
  userId: number;
  year: number;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  question?: string;
  laneOverride?: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
  privacyClassification?: 'private' | 'public';
  indexToMemory?: boolean;
}): Promise<AnalyzedDocumentResult> {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._\- ()]/g, '_').slice(0, 120);
  const lower = safeName.toLowerCase();
  const isPdf = lower.endsWith('.pdf') || params.mimeType === 'application/pdf';
  const documentType = detectDocumentType(safeName);
  const privacy = params.privacyClassification === 'public' ? 'public' : 'private';

  let extractedText = '';
  if (!isPdf) {
    if (lower.endsWith('.docx')) {
      const res = await mammoth.extractRawText({ buffer: params.buffer });
      extractedText = res.value.trim();
    } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
      extractedText = extractXlsxText(params.buffer);
    } else if (lower.endsWith('.pptx')) {
      extractedText = await extractPptxText(params.buffer);
    } else {
      extractedText = params.buffer.toString('utf8').trim();
    }
    if (!extractedText) {
      throw new Error(`Could not extract readable text from ${safeName}.`);
    }
  }

  const wordCount = extractedText ? extractedText.split(/\s+/).filter(Boolean).length : 0;
  const userQuestion = params.question?.trim() || 'Summarize the key points, figures, decisions, and risks in this document.';

  const prompt = `You are Lifemaxxing AI Document Analyst analyzing "${safeName}" (${documentType}) for the user's ${params.year} personal review.
Answer strictly from the attached file — never invent numbers, dates, or claims.
User question: "${userQuestion}"

Return valid JSON matching the schema with concise, grounded findings.${
    extractedText ? `\n\nDocument text:\n${extractedText.slice(0, 28000)}` : ''
  }`;

  const input = isPdf
    ? [
        {
          type: 'document' as const,
          mime_type: 'application/pdf',
          data: params.buffer.toString('base64'),
        },
        {
          type: 'text' as const,
          text: prompt,
        },
      ]
    : prompt;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      lane: { type: 'string', enum: ['Money', 'Work', 'Public', 'Life', 'Self'] },
      summary: { type: 'string' },
      keyPoints: { type: 'array', items: { type: 'string' } },
      structuredItems: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            value: { type: 'string' },
          },
          required: ['label', 'value'],
        },
      },
      answer: { type: 'string' },
      suggestedNextStep: { type: 'string' },
    },
    required: ['title', 'lane', 'summary', 'keyPoints', 'structuredItems', 'answer', 'suggestedNextStep'],
  };

  const ai = getAiClient();
  const interaction = await withGeminiRetry(() =>
    ai.interactions.create({
      model: GEMINI_HELIUM_MODEL_ID,
      input: input as Parameters<typeof ai.interactions.create>[0]['input'],
      response_format: { type: 'text', mime_type: 'application/json', schema },
      store: false,
    })
  );

  const parsed = parseJsonOutput<{
    title: string;
    lane: 'Money' | 'Work' | 'Public' | 'Life' | 'Self';
    summary: string;
    keyPoints: string[];
    structuredItems: Array<{ label: string; value: string }>;
    answer: string;
    suggestedNextStep: string;
  }>(interaction.output_text);

  const lane = params.laneOverride || parsed.lane || 'Work';
  const title = (parsed.title || safeName).slice(0, 96);
  const summary = (parsed.summary || '').slice(0, 800);
  const keyPoints = Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 10) : [];
  const structuredItems = Array.isArray(parsed.structuredItems) ? parsed.structuredItems.slice(0, 12) : [];
  const answer = (parsed.answer || summary).slice(0, 2000);
  const suggestedNextStep = (parsed.suggestedNextStep || '').slice(0, 400);

  let chunksIndexed = 0;
  let indexedToMemory = false;

  if (params.indexToMemory !== false) {
    const hash = sha256Hex(params.buffer);
    const today = new Date().toISOString().slice(0, 10);
    const eventDate = today.startsWith(`${params.year}-`) ? today : `${params.year}-06-15`;

    const [fileRow] = await db
      .insert(importedFiles)
      .values({
        userId: params.userId,
        category: lane === 'Money' ? 'financial' : 'professional',
        lane,
        sourcePlatform: 'document_analysis',
        fileName: safeName,
        mimeType: params.mimeType || (isPdf ? 'application/pdf' : 'application/octet-stream'),
        fileSizeBytes: params.buffer.length,
        sha256Hash: hash,
        status: 'completed',
        recordCount: 1,
        dateRangeStart: eventDate,
        dateRangeEnd: eventDate,
        privacyClassification: privacy,
        previewExcerpt: summary.slice(0, 320),
        rawPayloadBase64: null,
        extractedSummary: {
          documentType,
          summary,
          keyPoints,
          structuredItems,
          modelUsed: GEMINI_HELIUM_MODEL_ID,
          rawMediaDiscarded: true,
        },
        processedAt: new Date(),
      })
      .returning();

    const [eventRow] = await db
      .insert(normalizedEvents)
      .values({
        eventUid: sha256Hex(`${params.userId}:doc:${hash}:${Date.now()}`).slice(0, 32),
        userId: params.userId,
        mode: 'individual',
        sourcePlatform: 'document_analysis',
        sourceRecordId: `doc:${fileRow.id}`,
        originType: 'imported',
        eventType: 'journal_entry',
        category: lane,
        eventDate,
        eventTimestamp: eventDate,
        title,
        description: summary,
        metadata: {
          fileId: fileRow.id,
          documentType,
          keyPoints,
          structuredItems,
          modelUsed: GEMINI_HELIUM_MODEL_ID,
          rawMediaDiscarded: true,
        },
        evidenceRef: `${documentType} · ${safeName}`,
        evidenceQuote: (keyPoints[0] || summary).slice(0, 240),
        confidence: 'verified',
        impact: 3,
        privacyClassification: privacy,
        verificationStatus: 'verified',
      })
      .returning();

    const ragRes = await indexMemoryChunks({
      userId: params.userId,
      sourceTable: 'normalized_events',
      sourceId: String(eventRow.id),
      sourceType: 'note',
      sourceLabel: safeName,
      eventDate,
      lane,
      privacyClassification: privacy,
      text: `${title}\n${summary}\nKey Points:\n${keyPoints.join('\n')}\n${structuredItems.map((i) => `${i.label}: ${i.value}`).join('\n')}\n${extractedText.slice(0, 4000)}`,
      metadata: { fileId: fileRow.id, eventId: eventRow.id, documentType },
    });
    chunksIndexed = ragRes.indexed;
    indexedToMemory = true;
  }

  return {
    fileName: safeName,
    documentType,
    title,
    lane,
    summary,
    keyPoints,
    structuredItems,
    answer,
    suggestedNextStep,
    wordCount: wordCount || Math.round(summary.split(/\s+/).length),
    indexedToMemory,
    chunksIndexed,
    modelUsed: GEMINI_HELIUM_MODEL_ID,
  };
}
