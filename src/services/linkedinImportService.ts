import JSZip from 'jszip';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  importedFiles,
  normalizedEvents,
  reviewAnalyses,
  socialPosts,
} from '../db/schema.ts';
import { sha256Hex } from './crypto.ts';
import { normalizeDate } from './financialService.ts';
import { GEMINI_MODEL_ID, getAiClient, parseJsonOutput } from './geminiClient.ts';

// Strict archive security limits to prevent path traversal and ZIP bombs
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB upload ceiling
const MAX_ZIP_ENTRIES = 120;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB per extracted file
const MAX_TOTAL_UNCOMPRESSED_BYTES = 35 * 1024 * 1024; // 35 MB total uncompressed payload
const MAX_COMPRESSION_RATIO = 100; // reject >100:1 bomb ratios

export type LinkedInDataCategory =
  | 'profile'
  | 'employment'
  | 'education'
  | 'posts'
  | 'comments'
  | 'reactions'
  | 'connections'
  | 'milestones';

export const LINKEDIN_CATEGORIES: LinkedInDataCategory[] = [
  'profile',
  'employment',
  'education',
  'posts',
  'comments',
  'reactions',
  'connections',
  'milestones',
];

export interface LinkedInParsedRecord {
  category: LinkedInDataCategory;
  eventDate: string; // YYYY-MM-DD
  eventTimestamp: string | null;
  title: string;
  description: string;
  evidenceRef: string;
  evidenceQuote: string;
  sourceFilename: string;
  sourceRecordId: string;
  publicUrl?: string;
  hashtags?: string[];
  rawMetadata?: Record<string, unknown>;
}

export interface LinkedInFileOutcome {
  fileId: number;
  fileName: string;
  status: 'completed' | 'partial' | 'failed' | 'duplicate';
  recordsExtracted: number;
  duplicatesSkipped: number;
  byCategory: Partial<Record<LinkedInDataCategory, number>>;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  unsupportedFiles: string[];
  missingCategories: LinkedInDataCategory[];
  processedFiles: string[];
  errorMessage?: string;
}

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function sanitizeZipEntryPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0')) return null;
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (normalized.startsWith('/') || normalized.startsWith('~')) return null;
  const segments = normalized.split('/');
  if (segments.some((s) => s === '..')) return null;
  if (normalized.startsWith('__MACOSX') || segments.some((s) => s.startsWith('.'))) return null;
  return normalized;
}

function validateFileMagic(ext: string, buffer: Buffer): { valid: boolean; reason?: string } {
  if (buffer.length === 0) return { valid: false, reason: 'Uploaded file is empty.' };
  if (buffer.length > MAX_UPLOAD_BYTES) {
    return { valid: false, reason: `File exceeds the ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB safety limit.` };
  }
  if (ext === 'zip') {
    const isZipMagic =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07);
    if (!isZipMagic) {
      return { valid: false, reason: 'File does not have a valid ZIP archive header.' };
    }
  } else if (ext === 'pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { valid: false, reason: 'File does not have a valid PDF header.' };
    }
  } else if (!['csv', 'json', 'html', 'htm'].includes(ext)) {
    return {
      valid: false,
      reason: `Unsupported LinkedIn import format (.${ext || 'unknown'}). Allowed: ZIP, CSV, JSON, HTML, PDF.`,
    };
  }
  return { valid: true };
}

/**
 * RFC-4180 aware CSV parser that handles multiline quoted fields
 * (very common in LinkedIn Shares.csv / Positions.csv) and skips preamble notes
 * (very common in LinkedIn Connections.csv).
 */
function parseLinkedInCsv(rawText: string): { headers: string[]; rows: Record<string, string>[] } {
  const text = rawText.replace(/^\uFEFF/, '');
  const allRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(field.trim());
      field = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        allRows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) allRows.push(row);
  }

  if (allRows.length === 0) return { headers: [], rows: [] };

  // LinkedIn Connections.csv often has a "Notes:" preamble before the real header row
  let headerIdx = 0;
  for (let i = 0; i < Math.min(10, allRows.length); i++) {
    const cols = allRows[i];
    if (cols.length >= 2 && !/^notes\s*:/i.test(cols[0])) {
      headerIdx = i;
      break;
    }
  }

  const headers = allRows[headerIdx].map((h, i) => h.trim() || `col_${i + 1}`);
  const rows: Record<string, string>[] = [];
  for (let i = headerIdx + 1; i < allRows.length; i++) {
    const cols = allRows[i];
    if (cols.every((c) => !c)) continue;
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    rows.push(obj);
  }
  return { headers, rows };
}

function pickField(row: Record<string, string>, patterns: RegExp[]): string {
  const keys = Object.keys(row);
  for (const re of patterns) {
    const match = keys.find((k) => re.test(k.toLowerCase().trim()));
    if (match && row[match]?.trim()) return row[match].trim();
  }
  return '';
}

function parseLinkedInDate(raw: string, fallbackYear: number): { date: string; timestamp: string | null } {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { date: `${fallbackYear}-01-01`, timestamp: null };

  // LinkedIn timestamps often look like "2026-04-18 14:22:10" or "Apr 2024" or "2024" or "18 Apr 2026"
  if (/^\d{4}$/.test(trimmed)) {
    return { date: `${trimmed}-01-01`, timestamp: trimmed };
  }
  const monYear = trimmed.match(/^([A-Za-z]{3,9})\s+(\d{4})$/);
  if (monYear) {
    const parsed = new Date(`${monYear[1]} 1, ${monYear[2]} UTC`);
    if (!Number.isNaN(parsed.getTime())) {
      return { date: parsed.toISOString().slice(0, 10), timestamp: trimmed };
    }
  }
  const isoTs = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?)/);
  if (isoTs) {
    return { date: isoTs[1], timestamp: `${isoTs[1]}T${isoTs[2]}Z` };
  }
  const parsedAny = Date.parse(trimmed);
  if (!Number.isNaN(parsedAny)) {
    const d = new Date(parsedAny);
    if (d.getUTCFullYear() >= 1995 && d.getUTCFullYear() <= 2035) {
      return { date: d.toISOString().slice(0, 10), timestamp: trimmed };
    }
  }
  return { date: normalizeDate(trimmed, fallbackYear), timestamp: trimmed || null };
}

function classifyLinkedInCsvFilename(fileName: string, headers: string[]): LinkedInDataCategory | 'unsupported' {
  const lower = fileName.toLowerCase();
  const base = lower.split('/').pop() || lower;
  const hdrStr = headers.join(' ').toLowerCase();

  if (base === 'profile.csv' || (lower.includes('profile') && hdrStr.includes('headline'))) return 'profile';
  if (base === 'positions.csv' || lower.includes('position') || lower.includes('experience') || (hdrStr.includes('company name') && hdrStr.includes('title'))) return 'employment';
  if (base === 'education.csv' || lower.includes('education') || hdrStr.includes('school name')) return 'education';
  if (base === 'shares.csv' || base === 'posts.csv' || base === 'membershares.csv' || lower.includes('share') || (hdrStr.includes('sharecommentary') || hdrStr.includes('post text'))) return 'posts';
  if (base === 'comments.csv' || lower.includes('comment')) return 'comments';
  if (base === 'reactions.csv' || lower.includes('reaction')) return 'reactions';
  if (base === 'connections.csv' || lower.includes('connection')) return 'connections';
  if (
    lower.includes('certification') ||
    lower.includes('honor') ||
    lower.includes('award') ||
    lower.includes('skill') ||
    lower.includes('project') ||
    lower.includes('publication') ||
    lower.includes('recommendation') ||
    lower.includes('endorsement') ||
    lower.includes('event') ||
    lower.includes('learning') ||
    lower.includes('article')
  ) {
    return 'milestones';
  }
  // Ignore noisy non-narrative LinkedIn system CSVs
  if (
    lower.includes('security') ||
    lower.includes('login') ||
    lower.includes('ad_targeting') ||
    lower.includes('ads clicked') ||
    lower.includes('receipts') ||
    lower.includes('phone') ||
    lower.includes('email addresses') ||
    lower.includes('registration')
  ) {
    return 'unsupported';
  }
  // Fallback if headers look like posts/activity
  if (hdrStr.includes('date') && (hdrStr.includes('message') || hdrStr.includes('content') || hdrStr.includes('commentary'))) {
    return 'posts';
  }
  return 'unsupported';
}

function extractRecordsFromCsv(
  fileName: string,
  csvText: string,
  defaultYear: number
): { category: LinkedInDataCategory | 'unsupported'; records: LinkedInParsedRecord[] } {
  const { headers, rows } = parseLinkedInCsv(csvText);
  if (headers.length === 0 || rows.length === 0) return { category: 'unsupported', records: [] };

  const cat = classifyLinkedInCsvFilename(fileName, headers);
  if (cat === 'unsupported') return { category: 'unsupported', records: [] };

  const records: LinkedInParsedRecord[] = [];
  const cap = cat === 'connections' || cat === 'reactions' ? 180 : 250;

  rows.slice(0, cap).forEach((row, idx) => {
    const rowNum = idx + 2;
    const evidenceRef = `${fileName} · Row ${rowNum}`;

    if (cat === 'profile') {
      const first = pickField(row, [/^first\s*name$/]);
      const last = pickField(row, [/^last\s*name$/]);
      const fullName = [first, last].filter(Boolean).join(' ') || pickField(row, [/name/]) || 'LinkedIn Profile';
      const headline = pickField(row, [/headline/]);
      const summary = pickField(row, [/summary/, /about/]);
      const industry = pickField(row, [/industry/]);
      const geo = pickField(row, [/geo/, /location/]);
      const rawDate = pickField(row, [/date/, /updated/, /birth/]);
      const { date, timestamp } = parseLinkedInDate(rawDate, defaultYear);
      const description = [headline, industry && `Industry: ${industry}`, geo && `Location: ${geo}`, summary]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 800);
      records.push({
        category: 'profile',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `Profile: ${fullName}${headline ? ` — ${headline.slice(0, 60)}` : ''}`.slice(0, 96),
        description: description || 'Imported LinkedIn profile snapshot.',
        evidenceRef,
        evidenceQuote: [fullName, headline, summary.slice(0, 180)].filter(Boolean).join(' | ').slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:profile:${fileName}:${fullName}:${headline}`).slice(0, 40),
        rawMetadata: row,
      });
    } else if (cat === 'employment') {
      const company = pickField(row, [/company/, /organization/, /employer/]);
      const title = pickField(row, [/^title$/, /role/, /position/]);
      const desc = pickField(row, [/description/, /summary/]);
      const loc = pickField(row, [/location/]);
      const startRaw = pickField(row, [/start/, /from/]);
      const endRaw = pickField(row, [/finish/, /end/, /to/]);
      const { date, timestamp } = parseLinkedInDate(startRaw, defaultYear);
      const span = `${startRaw || 'Unknown start'} → ${endRaw || 'Present'}`;
      records.push({
        category: 'employment',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `${title || 'Role'}${company ? ` at ${company}` : ''}`.slice(0, 96),
        description: `${span}${loc ? ` · ${loc}` : ''}${desc ? ` — ${desc}` : ''}`.slice(0, 800),
        evidenceRef,
        evidenceQuote: `${company} | ${title} | ${span}`.slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:emp:${company}:${title}:${startRaw}`).slice(0, 40),
        rawMetadata: { ...row, startedOn: startRaw, finishedOn: endRaw },
      });
    } else if (cat === 'education') {
      const school = pickField(row, [/school/, /university/, /institution/]);
      const degree = pickField(row, [/degree/, /program/, /field/]);
      const activities = pickField(row, [/activities/, /notes/]);
      const startRaw = pickField(row, [/start/]);
      const endRaw = pickField(row, [/end/]);
      const { date, timestamp } = parseLinkedInDate(startRaw || endRaw, defaultYear);
      const span = [startRaw, endRaw].filter(Boolean).join(' – ');
      records.push({
        category: 'education',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `Education: ${degree ? `${degree}, ` : ''}${school || 'Institution'}`.slice(0, 96),
        description: [span, activities].filter(Boolean).join(' · ').slice(0, 800) || `Studied at ${school}`,
        evidenceRef,
        evidenceQuote: `${school} | ${degree} | ${span}`.slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:edu:${school}:${degree}:${startRaw}`).slice(0, 40),
        rawMetadata: row,
      });
    } else if (cat === 'posts') {
      const rawDate = pickField(row, [/date/, /time/, /published/, /created/]);
      const commentary = pickField(row, [/sharecommentary/, /commentary/, /content/, /text/, /body/, /message/]);
      const link = pickField(row, [/sharelink/, /link/, /url/, /permalink/]);
      if (!commentary && !link) return;
      const { date, timestamp } = parseLinkedInDate(rawDate, defaultYear);
      const hashtags = commentary.match(/#[\w]+/g) ?? [];
      records.push({
        category: 'posts',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `Post: ${(commentary || 'Shared LinkedIn update').slice(0, 76)}`.slice(0, 96),
        description: (commentary || `Shared link: ${link}`).slice(0, 800),
        evidenceRef,
        evidenceQuote: (commentary || link).slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:post:${date}:${link}:${commentary.slice(0, 120)}`).slice(0, 40),
        publicUrl: link && link.startsWith('http') ? link : undefined,
        hashtags,
        rawMetadata: row,
      });
    } else if (cat === 'comments') {
      const rawDate = pickField(row, [/date/, /time/]);
      const message = pickField(row, [/message/, /comment/, /text/, /body/]);
      const link = pickField(row, [/link/, /url/]);
      if (!message) return;
      const { date, timestamp } = parseLinkedInDate(rawDate, defaultYear);
      records.push({
        category: 'comments',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `Comment: ${message.slice(0, 72)}`.slice(0, 96),
        description: message.slice(0, 600),
        evidenceRef,
        evidenceQuote: message.slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:cmt:${date}:${link}:${message.slice(0, 100)}`).slice(0, 40),
        publicUrl: link && link.startsWith('http') ? link : undefined,
        rawMetadata: row,
      });
    } else if (cat === 'reactions') {
      const rawDate = pickField(row, [/date/, /time/]);
      const reactionType = pickField(row, [/type/, /reaction/]) || 'LIKE';
      const link = pickField(row, [/link/, /url/]);
      const { date, timestamp } = parseLinkedInDate(rawDate, defaultYear);
      records.push({
        category: 'reactions',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `Reaction: ${reactionType}`,
        description: link ? `Reacted (${reactionType}) to ${link}` : `Reacted (${reactionType}) on LinkedIn`,
        evidenceRef,
        evidenceQuote: `${rawDate || date} | ${reactionType}${link ? ` | ${link}` : ''}`.slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:react:${date}:${reactionType}:${link}`).slice(0, 40),
        publicUrl: link && link.startsWith('http') ? link : undefined,
        rawMetadata: row,
      });
    } else if (cat === 'connections') {
      const first = pickField(row, [/first\s*name/]);
      const last = pickField(row, [/last\s*name/]);
      const name = [first, last].filter(Boolean).join(' ') || pickField(row, [/name/]) || 'Connection';
      const company = pickField(row, [/company/]);
      const pos = pickField(row, [/position/, /title/]);
      const rawDate = pickField(row, [/connected/, /date/]);
      const { date, timestamp } = parseLinkedInDate(rawDate, defaultYear);
      records.push({
        category: 'connections',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `Connected: ${name}${company ? ` (${company})` : ''}`.slice(0, 96),
        description: [pos, company, rawDate && `Connected ${rawDate}`].filter(Boolean).join(' · ').slice(0, 500),
        evidenceRef,
        evidenceQuote: `${name} | ${pos} | ${company} | ${rawDate}`.slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:conn:${name}:${company}:${rawDate}`).slice(0, 40),
        rawMetadata: { company, position: pos, connectedOn: rawDate },
      });
    } else {
      // milestones (certifications, skills, honors, projects, publications, recommendations, events, articles)
      const label = pickField(row, [/name/, /title/, /course/, /skill/, /subject/, /headline/]) || fileName.replace(/\.csv$/i, '');
      const issuer = pickField(row, [/authority/, /issuer/, /company/, /publisher/, /organizer/]);
      const desc = pickField(row, [/description/, /text/, /body/, /summary/, /url/, /note/]);
      const rawDate = pickField(row, [/date/, /started/, /finished/, /issued/, /time/, /created/]);
      const { date, timestamp } = parseLinkedInDate(rawDate, defaultYear);
      records.push({
        category: 'milestones',
        eventDate: date,
        eventTimestamp: timestamp,
        title: `${fileName.replace(/\.csv$/i, '').slice(0, 20)}: ${label}`.slice(0, 96),
        description: [issuer, desc].filter(Boolean).join(' · ').slice(0, 600) || label,
        evidenceRef,
        evidenceQuote: [label, issuer, desc.slice(0, 140)].filter(Boolean).join(' | ').slice(0, 320),
        sourceFilename: fileName,
        sourceRecordId: sha256Hex(`li:ms:${fileName}:${label}:${rawDate}:${idx}`).slice(0, 40),
        rawMetadata: row,
      });
    }
  });

  return { category: cat, records };
}

function extractRecordsFromHtml(fileName: string, html: string, defaultYear: number): LinkedInParsedRecord[] {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const articleTitle = (titleMatch?.[1] || fileName.replace(/\.html?$/i, '')).trim();
  const dateMatch =
    html.match(/(\d{4}-\d{2}-\d{2})/) ||
    html.match(/datetime=["']([^"']+)["']/i) ||
    html.match(/Published[^<]{0,20}(\d{4})/i);
  const { date, timestamp } = parseLinkedInDate(dateMatch?.[1] || '', defaultYear);
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.length < 20) return [];
  const isArticle = /article|post/i.test(fileName) || stripped.length > 400;
  return [
    {
      category: isArticle ? 'posts' : 'milestones',
      eventDate: date,
      eventTimestamp: timestamp,
      title: articleTitle.slice(0, 96),
      description: stripped.slice(0, 800),
      evidenceRef: `${fileName} · HTML Document`,
      evidenceQuote: stripped.slice(0, 300),
      sourceFilename: fileName,
      sourceRecordId: sha256Hex(`li:html:${fileName}:${sha256Hex(stripped).slice(0, 16)}`).slice(0, 40),
    },
  ];
}

function extractRecordsFromJson(fileName: string, jsonText: string, defaultYear: number): LinkedInParsedRecord[] {
  const parsed = JSON.parse(jsonText) as unknown;
  const list: Record<string, unknown>[] = Array.isArray(parsed)
    ? parsed.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    : parsed && typeof parsed === 'object'
    ? (Object.values(parsed as Record<string, unknown>).find((v) => Array.isArray(v)) as Record<string, unknown>[]) ||
      [parsed as Record<string, unknown>]
    : [];

  const records: LinkedInParsedRecord[] = [];
  list.slice(0, 200).forEach((item, idx) => {
    const rawDate = String(item.date ?? item.createdAt ?? item.publishedAt ?? item.timestamp ?? item.startedOn ?? '');
    const { date, timestamp } = parseLinkedInDate(rawDate, defaultYear);
    const text = String(item.commentary ?? item.text ?? item.content ?? item.description ?? item.summary ?? item.message ?? '').trim();
    const title = String(item.title ?? item.headline ?? item.name ?? text.slice(0, 72) ?? `Record #${idx + 1}`).trim();
    const lowerCat = String(item.category ?? item.type ?? fileName).toLowerCase();
    const category: LinkedInDataCategory = lowerCat.includes('profile')
      ? 'profile'
      : lowerCat.includes('position') || lowerCat.includes('job') || lowerCat.includes('employ')
      ? 'employment'
      : lowerCat.includes('edu')
      ? 'education'
      : lowerCat.includes('comment')
      ? 'comments'
      : lowerCat.includes('react')
      ? 'reactions'
      : lowerCat.includes('connect')
      ? 'connections'
      : lowerCat.includes('post') || lowerCat.includes('share')
      ? 'posts'
      : 'milestones';

    records.push({
      category,
      eventDate: date,
      eventTimestamp: timestamp,
      title: title.slice(0, 96),
      description: (text || JSON.stringify(item)).slice(0, 800),
      evidenceRef: `${fileName} · Item ${idx + 1}`,
      evidenceQuote: (text || title).slice(0, 320),
      sourceFilename: fileName,
      sourceRecordId: item.id
        ? sha256Hex(`li:json:${fileName}:${String(item.id)}`).slice(0, 40)
        : sha256Hex(`li:json:${fileName}:${date}:${title}:${idx}`).slice(0, 40),
      publicUrl: typeof item.url === 'string' && item.url.startsWith('http') ? item.url : undefined,
      rawMetadata: item,
    });
  });
  return records;
}

async function extractRecordsFromPdfProfile(
  fileName: string,
  buffer: Buffer,
  defaultYear: number
): Promise<LinkedInParsedRecord[]> {
  const ai = getAiClient();
  const schema = {
    type: 'object',
    properties: {
      records: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            category: {
              type: 'string',
              enum: ['profile', 'employment', 'education', 'posts', 'milestones'],
            },
            eventDate: { type: 'string', description: 'YYYY-MM-DD (use Jan 01 if only year is given)' },
            title: { type: 'string' },
            description: { type: 'string' },
            evidenceQuote: { type: 'string' },
            pageRef: { type: 'string', description: 'e.g. Page 1' },
          },
          required: ['category', 'eventDate', 'title', 'description', 'evidenceQuote', 'pageRef'],
        },
      },
    },
    required: ['records'],
  };

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL_ID,
    system_instruction: `Extract factual profile, employment history, education history, certifications, honors, and skills from this LinkedIn PDF profile export.
Never invent dates, titles, companies, or achievements. Use exact wording from the PDF in evidenceQuote and exact page number in pageRef. Fallback year only when no date exists: ${defaultYear}.`,
    input: [
      {
        type: 'document',
        mime_type: 'application/pdf',
        data: buffer.toString('base64'),
      },
      {
        type: 'text',
        text: `Parse LinkedIn PDF export "${fileName}" into structured career history records.`,
      },
    ],
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: { type: 'text', mime_type: 'application/json', schema },
  });

  const parsed = parseJsonOutput<{
    records: {
      category: 'profile' | 'employment' | 'education' | 'posts' | 'milestones';
      eventDate: string;
      title: string;
      description: string;
      evidenceQuote: string;
      pageRef: string;
    }[];
  }>(interaction.output_text);

  return (parsed.records || []).map((r, idx) => {
    const { date, timestamp } = parseLinkedInDate(r.eventDate, defaultYear);
    return {
      category: r.category,
      eventDate: date,
      eventTimestamp: timestamp,
      title: r.title.slice(0, 96),
      description: r.description.slice(0, 800),
      evidenceRef: `${fileName} · ${r.pageRef || `Section ${idx + 1}`}`,
      evidenceQuote: r.evidenceQuote.slice(0, 320),
      sourceFilename: fileName,
      sourceRecordId: sha256Hex(`li:pdf:${fileName}:${r.category}:${r.title}:${date}`).slice(0, 40),
    };
  });
}

function mapCategoryToEventType(cat: LinkedInDataCategory): string {
  switch (cat) {
    case 'posts':
      return 'content_published';
    case 'profile':
    case 'employment':
    case 'education':
    case 'milestones':
      return 'milestone';
    case 'comments':
    case 'reactions':
    case 'connections':
      return 'activity_log';
  }
}

async function persistLinkedInRecords(params: {
  userId: number;
  mode: 'individual' | 'team';
  fileId: number;
  records: LinkedInParsedRecord[];
}) {
  let inserted = 0;
  let dupSkipped = 0;
  const byCategory: Partial<Record<LinkedInDataCategory, number>> = {};
  const dates: string[] = [];

  const lane = params.mode === 'team' ? 'Decisions' : 'Public';

  // Fetch existing LinkedIn sourceRecordIds for this user to accurately count duplicates
  const existing = await db
    .select({ sourceRecordId: normalizedEvents.sourceRecordId })
    .from(normalizedEvents)
    .where(and(eq(normalizedEvents.userId, params.userId), eq(normalizedEvents.sourcePlatform, 'linkedin')));
  const existingIds = new Set(existing.map((e) => e.sourceRecordId));

  for (const rec of params.records) {
    if (existingIds.has(rec.sourceRecordId)) {
      dupSkipped++;
      continue;
    }
    existingIds.add(rec.sourceRecordId);
    dates.push(rec.eventDate);
    byCategory[rec.category] = (byCategory[rec.category] ?? 0) + 1;

    const eventUid = sha256Hex(`${params.userId}:linkedin:${rec.sourceRecordId}`).slice(0, 32);

    if (rec.category === 'posts') {
      await db
        .insert(socialPosts)
        .values({
          userId: params.userId,
          platform: 'linkedin',
          platformPostId: rec.sourceRecordId,
          originType: 'imported',
          contentType: 'linkedin_post',
          caption: rec.description,
          publishedAt: rec.eventTimestamp || rec.eventDate,
          publicUrl: rec.publicUrl ?? null,
          hashtags: rec.hashtags ?? [],
          rawPayload: {
            sourceFilename: rec.sourceFilename,
            evidenceRef: rec.evidenceRef,
            fileId: params.fileId,
          },
        })
        .onConflictDoNothing();
    }

    await db
      .insert(normalizedEvents)
      .values({
        eventUid,
        userId: params.userId,
        mode: params.mode,
        sourcePlatform: 'linkedin',
        sourceRecordId: rec.sourceRecordId,
        originType: 'imported',
        eventType: mapCategoryToEventType(rec.category),
        category: lane,
        eventDate: rec.eventDate,
        eventTimestamp: rec.eventTimestamp,
        title: rec.title,
        description: rec.description,
        metadata: {
          linkedinCategory: rec.category,
          sourceFilename: rec.sourceFilename,
          fileId: params.fileId,
          publicUrl: rec.publicUrl ?? null,
          raw: rec.rawMetadata ?? {},
        },
        evidenceRef: rec.evidenceRef,
        evidenceQuote: rec.evidenceQuote,
        confidence: 'verified',
        impact: rec.category === 'employment' || rec.category === 'posts' ? 3 : 2,
        privacyClassification: rec.category === 'connections' || rec.category === 'reactions' ? 'private' : 'public',
        verificationStatus: 'verified',
      })
      .onConflictDoNothing();

    inserted++;
  }

  dates.sort();
  return {
    inserted,
    dupSkipped,
    byCategory,
    dateRangeStart: dates[0] ?? null,
    dateRangeEnd: dates[dates.length - 1] ?? null,
  };
}

export async function processLinkedInImport(params: {
  userId: number;
  mode: 'individual' | 'team';
  year: number;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  forceRetryFileId?: number;
}): Promise<LinkedInFileOutcome> {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._\- ()]/g, '_').slice(0, 120) || 'linkedin_export';
  const ext = getExt(safeName);
  const magic = validateFileMagic(ext, params.buffer);

  if (!magic.valid) {
    return {
      fileId: 0,
      fileName: safeName,
      status: 'failed',
      recordsExtracted: 0,
      duplicatesSkipped: 0,
      byCategory: {},
      dateRangeStart: null,
      dateRangeEnd: null,
      unsupportedFiles: [],
      missingCategories: [...LINKEDIN_CATEGORIES],
      processedFiles: [],
      errorMessage: magic.reason,
    };
  }

  const hash = sha256Hex(params.buffer);
  if (!params.forceRetryFileId) {
    const dupCheck = await db
      .select({ id: importedFiles.id, status: importedFiles.status })
      .from(importedFiles)
      .where(
        and(
          eq(importedFiles.userId, params.userId),
          eq(importedFiles.sourcePlatform, 'linkedin'),
          eq(importedFiles.sha256Hash, hash)
        )
      );
    if (dupCheck.length > 0 && dupCheck[0].status === 'completed') {
      return {
        fileId: dupCheck[0].id,
        fileName: safeName,
        status: 'duplicate',
        recordsExtracted: 0,
        duplicatesSkipped: 1,
        byCategory: {},
        dateRangeStart: null,
        dateRangeEnd: null,
        unsupportedFiles: [],
        missingCategories: [],
        processedFiles: [],
        errorMessage: 'This exact LinkedIn export file has already been imported.',
      };
    }
  }

  const lane = params.mode === 'team' ? 'Decisions' : 'Public';
  const storeBase64 = params.buffer.length <= 2 * 1024 * 1024 ? params.buffer.toString('base64') : null;

  let fileId: number;
  if (params.forceRetryFileId) {
    fileId = params.forceRetryFileId;
    await db
      .update(importedFiles)
      .set({ status: 'processing', errorMessage: null })
      .where(and(eq(importedFiles.id, fileId), eq(importedFiles.userId, params.userId)));
  } else {
    const [inserted] = await db
      .insert(importedFiles)
      .values({
        userId: params.userId,
        category: 'social',
        lane,
        sourcePlatform: 'linkedin',
        fileName: safeName,
        mimeType: params.mimeType || 'application/octet-stream',
        fileSizeBytes: params.buffer.length,
        sha256Hash: hash,
        status: 'processing',
        privacyClassification: 'public',
        rawPayloadBase64: storeBase64,
      })
      .returning();
    fileId = inserted.id;
  }

  const allRecords: LinkedInParsedRecord[] = [];
  const processedFiles: string[] = [];
  const unsupportedFiles: string[] = [];
  const fileErrors: string[] = [];

  try {
    if (ext === 'zip') {
      const zip = await JSZip.loadAsync(params.buffer);
      const entries = Object.entries(zip.files);
      if (entries.length > MAX_ZIP_ENTRIES) {
        throw new Error(`Archive contains ${entries.length} entries, exceeding the safety limit of ${MAX_ZIP_ENTRIES}.`);
      }

      let totalUncompressed = 0;

      for (const [rawPath, entry] of entries) {
        if (entry.dir) continue;
        const safePath = sanitizeZipEntryPath(rawPath);
        if (!safePath) {
          unsupportedFiles.push(`${rawPath} (skipped unsafe path)`);
          continue;
        }
        const entryExt = getExt(safePath);
        if (!['csv', 'json', 'html', 'htm', 'pdf'].includes(entryExt)) {
          unsupportedFiles.push(safePath);
          continue;
        }

        const entryData = await entry.async('nodebuffer');
        if (entryData.length > MAX_ENTRY_UNCOMPRESSED_BYTES) {
          unsupportedFiles.push(`${safePath} (exceeds 10 MB entry limit)`);
          continue;
        }
        totalUncompressed += entryData.length;
        if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
          throw new Error('ZIP archive exceeds the 35 MB decompressed safety limit.');
        }

        // Check compression ratio guard against archive bombs
        const meta = (entry as unknown as { _data?: { compressedSize?: number } })._data;
        if (meta?.compressedSize && meta.compressedSize > 0 && entryData.length / meta.compressedSize > MAX_COMPRESSION_RATIO) {
          throw new Error(`Suspicious compression ratio detected in "${safePath}". Import blocked for safety.`);
        }

        const baseName = safePath.split('/').pop() || safePath;
        try {
          if (entryExt === 'csv') {
            const { category, records } = extractRecordsFromCsv(baseName, entryData.toString('utf8'), params.year);
            if (category === 'unsupported' || records.length === 0) {
              unsupportedFiles.push(safePath);
            } else {
              allRecords.push(...records);
              processedFiles.push(safePath);
            }
          } else if (entryExt === 'json') {
            const recs = extractRecordsFromJson(baseName, entryData.toString('utf8'), params.year);
            if (recs.length > 0) {
              allRecords.push(...recs);
              processedFiles.push(safePath);
            } else {
              unsupportedFiles.push(safePath);
            }
          } else if (entryExt === 'html' || entryExt === 'htm') {
            const recs = extractRecordsFromHtml(baseName, entryData.toString('utf8'), params.year);
            if (recs.length > 0) {
              allRecords.push(...recs);
              processedFiles.push(safePath);
            } else {
              unsupportedFiles.push(safePath);
            }
          } else if (entryExt === 'pdf') {
            const recs = await extractRecordsFromPdfProfile(baseName, entryData, params.year);
            if (recs.length > 0) {
              allRecords.push(...recs);
              processedFiles.push(safePath);
            } else {
              unsupportedFiles.push(safePath);
            }
          }
        } catch (innerErr) {
          fileErrors.push(`${safePath}: ${innerErr instanceof Error ? innerErr.message : 'parse error'}`);
        }
      }
    } else if (ext === 'csv') {
      const { category, records } = extractRecordsFromCsv(safeName, params.buffer.toString('utf8'), params.year);
      if (category === 'unsupported') {
        unsupportedFiles.push(safeName);
      } else {
        allRecords.push(...records);
        processedFiles.push(safeName);
      }
    } else if (ext === 'json') {
      const recs = extractRecordsFromJson(safeName, params.buffer.toString('utf8'), params.year);
      allRecords.push(...recs);
      processedFiles.push(safeName);
    } else if (ext === 'html' || ext === 'htm') {
      const recs = extractRecordsFromHtml(safeName, params.buffer.toString('utf8'), params.year);
      allRecords.push(...recs);
      processedFiles.push(safeName);
    } else if (ext === 'pdf') {
      const recs = await extractRecordsFromPdfProfile(safeName, params.buffer, params.year);
      allRecords.push(...recs);
      processedFiles.push(safeName);
    }

    const saved = await persistLinkedInRecords({
      userId: params.userId,
      mode: params.mode,
      fileId,
      records: allRecords,
    });

    const missingCategories = LINKEDIN_CATEGORIES.filter((c) => !saved.byCategory[c]);
    const finalStatus: 'completed' | 'partial' | 'failed' =
      allRecords.length === 0 && fileErrors.length > 0
        ? 'failed'
        : fileErrors.length > 0 || (saved.inserted === 0 && saved.dupSkipped === 0)
        ? 'partial'
        : 'completed';

    const preview = allRecords
      .slice(0, 3)
      .map((r) => `[${r.category}] ${r.eventDate} — ${r.title}`)
      .join('\n');

    await db
      .update(importedFiles)
      .set({
        status: finalStatus,
        recordCount: saved.inserted,
        dateRangeStart: saved.dateRangeStart,
        dateRangeEnd: saved.dateRangeEnd,
        previewExcerpt: preview || (unsupportedFiles.length ? `Skipped: ${unsupportedFiles.slice(0, 5).join(', ')}` : 'No recognizable LinkedIn rows found.'),
        errorMessage: fileErrors.length > 0 ? fileErrors.slice(0, 3).join(' | ') : null,
        extractedSummary: {
          byCategory: saved.byCategory,
          duplicatesSkipped: saved.dupSkipped,
          processedFiles,
          unsupportedFiles: unsupportedFiles.slice(0, 30),
          missingCategories,
          originType: 'imported',
        },
        processedAt: new Date(),
      })
      .where(eq(importedFiles.id, fileId));

    return {
      fileId,
      fileName: safeName,
      status: finalStatus,
      recordsExtracted: saved.inserted,
      duplicatesSkipped: saved.dupSkipped,
      byCategory: saved.byCategory,
      dateRangeStart: saved.dateRangeStart,
      dateRangeEnd: saved.dateRangeEnd,
      unsupportedFiles: unsupportedFiles.slice(0, 30),
      missingCategories,
      processedFiles,
      errorMessage: fileErrors.length > 0 ? fileErrors.slice(0, 3).join(' | ') : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'LinkedIn import failed.';
    await db
      .update(importedFiles)
      .set({
        status: 'failed',
        errorMessage: msg,
        processedAt: new Date(),
      })
      .where(eq(importedFiles.id, fileId));

    return {
      fileId,
      fileName: safeName,
      status: 'failed',
      recordsExtracted: 0,
      duplicatesSkipped: 0,
      byCategory: {},
      dateRangeStart: null,
      dateRangeEnd: null,
      unsupportedFiles,
      missingCategories: [...LINKEDIN_CATEGORIES],
      processedFiles,
      errorMessage: msg,
    };
  }
}

export async function getLinkedInSummary(userId: number) {
  const [files, events, savedAnalysis] = await Promise.all([
    db
      .select({
        id: importedFiles.id,
        fileName: importedFiles.fileName,
        mimeType: importedFiles.mimeType,
        fileSizeBytes: importedFiles.fileSizeBytes,
        status: importedFiles.status,
        recordCount: importedFiles.recordCount,
        dateRangeStart: importedFiles.dateRangeStart,
        dateRangeEnd: importedFiles.dateRangeEnd,
        errorMessage: importedFiles.errorMessage,
        previewExcerpt: importedFiles.previewExcerpt,
        extractedSummary: importedFiles.extractedSummary,
        canRetry: importedFiles.rawPayloadBase64,
        createdAt: importedFiles.createdAt,
        processedAt: importedFiles.processedAt,
      })
      .from(importedFiles)
      .where(and(eq(importedFiles.userId, userId), eq(importedFiles.sourcePlatform, 'linkedin')))
      .orderBy(desc(importedFiles.createdAt)),
    db
      .select()
      .from(normalizedEvents)
      .where(and(eq(normalizedEvents.userId, userId), eq(normalizedEvents.sourcePlatform, 'linkedin')))
      .orderBy(desc(normalizedEvents.eventDate)),
    db
      .select()
      .from(reviewAnalyses)
      .where(and(eq(reviewAnalyses.userId, userId), eq(reviewAnalyses.mode, 'linkedin')))
      .orderBy(desc(reviewAnalyses.updatedAt))
      .limit(1),
  ]);

  const countsByCategory: Record<LinkedInDataCategory, number> = {
    profile: 0,
    employment: 0,
    education: 0,
    posts: 0,
    comments: 0,
    reactions: 0,
    connections: 0,
    milestones: 0,
  };

  let earliestDate: string | null = null;
  let latestDate: string | null = null;
  let importedCount = 0;
  let apiCount = 0;

  for (const ev of events) {
    const meta = (ev.metadata || {}) as { linkedinCategory?: string };
    const cat = meta.linkedinCategory as LinkedInDataCategory | undefined;
    if (cat && cat in countsByCategory) countsByCategory[cat]++;
    if (ev.originType === 'imported') importedCount++;
    else apiCount++;
    if (!earliestDate || ev.eventDate < earliestDate) earliestDate = ev.eventDate;
    if (!latestDate || ev.eventDate > latestDate) latestDate = ev.eventDate;
  }

  const missingCategories = LINKEDIN_CATEGORIES.filter((c) => countsByCategory[c] === 0);
  const duplicatesSkippedTotal = files.reduce((sum, f) => {
    const summary = (f.extractedSummary || {}) as { duplicatesSkipped?: number };
    return sum + (Number(summary.duplicatesSkipped) || 0);
  }, 0);

  return {
    files: files.map((f) => ({ ...f, canRetry: Boolean(f.canRetry) })),
    totalRecords: events.length,
    importedCount,
    apiCount,
    duplicatesSkippedTotal,
    countsByCategory,
    missingCategories,
    dateRangeStart: earliestDate,
    dateRangeEnd: latestDate,
    records: events.slice(0, 250).map((e) => ({
      id: e.id,
      eventDate: e.eventDate,
      eventTimestamp: e.eventTimestamp,
      category: ((e.metadata || {}) as { linkedinCategory?: string }).linkedinCategory || 'milestones',
      title: e.title,
      description: e.description,
      evidenceRef: e.evidenceRef,
      evidenceQuote: e.evidenceQuote,
      originType: e.originType,
      sourceFilename: ((e.metadata || {}) as { sourceFilename?: string }).sourceFilename || e.evidenceRef,
      publicUrl: ((e.metadata || {}) as { publicUrl?: string | null }).publicUrl ?? null,
      privacyClassification: e.privacyClassification,
    })),
    analysis: savedAnalysis[0]?.analysisJson ?? null,
  };
}

export async function deleteLinkedInFileAndEvents(userId: number, fileId: number) {
  // Remove linked normalized_events created by this import
  await db
    .delete(normalizedEvents)
    .where(
      and(
        eq(normalizedEvents.userId, userId),
        sql`(${normalizedEvents.metadata}->>'fileId')::int = ${fileId}`
      )
    );
  // Remove linked social_posts created by this import
  await db
    .delete(socialPosts)
    .where(
      and(
        eq(socialPosts.userId, userId),
        sql`(${socialPosts.rawPayload}->>'fileId')::int = ${fileId}`
      )
    );
  await db
    .delete(importedFiles)
    .where(and(eq(importedFiles.id, fileId), eq(importedFiles.userId, userId)));
}

export async function clearAllLinkedInData(userId: number) {
  await db
    .delete(normalizedEvents)
    .where(and(eq(normalizedEvents.userId, userId), eq(normalizedEvents.sourcePlatform, 'linkedin')));
  await db
    .delete(socialPosts)
    .where(and(eq(socialPosts.userId, userId), eq(socialPosts.platform, 'linkedin')));
  await db
    .delete(importedFiles)
    .where(and(eq(importedFiles.userId, userId), eq(importedFiles.sourcePlatform, 'linkedin')));
  await db
    .delete(reviewAnalyses)
    .where(and(eq(reviewAnalyses.userId, userId), eq(reviewAnalyses.mode, 'linkedin')));
}

export async function generateLinkedInAnalysis(userId: number, year: number) {
  const summary = await getLinkedInSummary(userId);
  if (summary.totalRecords === 0) {
    throw new Error('No imported LinkedIn records found. Upload a LinkedIn ZIP, CSV, JSON, HTML, or PDF export first.');
  }

  const ai = getAiClient();
  const schema = {
    type: 'object',
    properties: {
      professionalYearSummary: {
        type: 'object',
        properties: {
          headline: { type: 'string' },
          narrative: { type: 'string' },
          verifiedFacts: { type: 'array', items: { type: 'string' } },
          interpretations: { type: 'array', items: { type: 'string' } },
          coverageHonestyNote: { type: 'string' },
        },
        required: ['headline', 'narrative', 'verifiedFacts', 'interpretations', 'coverageHonestyNote'],
      },
      careerTimeline: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            date: { type: 'string' },
            title: { type: 'string' },
            organization: { type: 'string' },
            detail: { type: 'string' },
            evidenceRef: { type: 'string' },
            isVerified: { type: 'boolean' },
          },
          required: ['date', 'title', 'detail', 'evidenceRef', 'isVerified'],
        },
      },
      publishingActivityReport: {
        type: 'object',
        properties: {
          totalPosts: { type: 'integer' },
          totalComments: { type: 'integer' },
          totalReactions: { type: 'integer' },
          peakPeriod: { type: 'string' },
          cadenceSummary: { type: 'string' },
          monthlyCounts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                month: { type: 'string' },
                posts: { type: 'integer' },
                comments: { type: 'integer' },
              },
              required: ['month', 'posts', 'comments'],
            },
          },
        },
        required: ['totalPosts', 'totalComments', 'totalReactions', 'peakPeriod', 'cadenceSummary', 'monthlyCounts'],
      },
      professionalMilestones: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            date: { type: 'string' },
            title: { type: 'string' },
            category: { type: 'string' },
            evidenceQuote: { type: 'string' },
            evidenceRef: { type: 'string' },
          },
          required: ['date', 'title', 'category', 'evidenceQuote', 'evidenceRef'],
        },
      },
      recurringContentThemes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            theme: { type: 'string' },
            summary: { type: 'string' },
            evidenceRefs: { type: 'array', items: { type: 'string' } },
            confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
          },
          required: ['theme', 'summary', 'evidenceRefs', 'confidence'],
        },
      },
      positioningChanges: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            period: { type: 'string' },
            beforeSignal: { type: 'string' },
            afterSignal: { type: 'string' },
            interpretation: { type: 'string' },
            evidenceRefs: { type: 'array', items: { type: 'string' } },
          },
          required: ['period', 'beforeSignal', 'afterSignal', 'interpretation', 'evidenceRefs'],
        },
      },
      evidenceBasedGrowthObservations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            observation: { type: 'string' },
            confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
            evidenceRefs: { type: 'array', items: { type: 'string' } },
          },
          required: ['observation', 'confidence', 'evidenceRefs'],
        },
      },
      opportunitiesAndRecommendations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            priority: { type: 'string', enum: ['high', 'medium', 'low'] },
            action: { type: 'string' },
            rationale: { type: 'string' },
            groundedIn: { type: 'string' },
          },
          required: ['priority', 'action', 'rationale', 'groundedIn'],
        },
      },
    },
    required: [
      'professionalYearSummary',
      'careerTimeline',
      'publishingActivityReport',
      'professionalMilestones',
      'recurringContentThemes',
      'positioningChanges',
      'evidenceBasedGrowthObservations',
      'opportunitiesAndRecommendations',
    ],
  };

  const compactRecords = summary.records.slice(0, 160).map((r) => ({
    date: r.eventDate,
    category: r.category,
    origin: r.originType,
    title: r.title,
    desc: r.description.slice(0, 320),
    evidenceRef: r.evidenceRef,
    quote: (r.evidenceQuote || '').slice(0, 180),
  }));

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL_ID,
    system_instruction: `You are Lifemaxxing AI analyzing ONLY verified user-imported LinkedIn archive records for year ${year}.

NON-NEGOTIABLE RULES:
1. Clearly separate verified facts (directly present in uploaded records) from AI-generated interpretations.
2. Never fabricate missing posts, impressions, follower counts, job dates, or engagement metrics.
3. Missing categories in this import are: [${summary.missingCategories.join(', ') || 'none'}]. Acknowledge them plainly in coverageHonestyNote.
4. Every claim must cite exact evidenceRef values from the dataset.
5. Label confidence honestly: strong / weak / guess.`,
    input: `Category Counts: ${JSON.stringify(summary.countsByCategory)}\nDate Range: ${summary.dateRangeStart || 'unknown'} to ${summary.dateRangeEnd || 'unknown'}\nImported Records (${compactRecords.length}):\n${JSON.stringify(compactRecords)}`,
    generation_config: { thinking_level: 'medium' },
    store: false,
    response_format: { type: 'text', mime_type: 'application/json', schema },
  });

  const analysis = {
    generatedAt: new Date().toISOString(),
    year,
    totalRecordsAnalyzed: compactRecords.length,
    originLabel: 'Imported LinkedIn Archive (No API Sign-in)',
    ...parseJsonOutput<Record<string, unknown>>(interaction.output_text),
  };

  await db
    .insert(reviewAnalyses)
    .values({
      userId,
      mode: 'linkedin',
      year,
      ownerLabel: 'LinkedIn Career & Publishing Review',
      analysisJson: analysis,
      askHistoryJson: [],
      revisionCount: 0,
    })
    .onConflictDoUpdate({
      target: [reviewAnalyses.userId, reviewAnalyses.mode, reviewAnalyses.year],
      set: {
        analysisJson: analysis,
        updatedAt: new Date(),
      },
    });

  return analysis;
}
