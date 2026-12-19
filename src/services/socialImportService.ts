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
import { getLinkedInSummary, clearAllLinkedInData } from './linkedinImportService.ts';

export type SocialExportPlatform =
  | 'linkedin'
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'threads'
  | 'x';

export type SocialDataCategory =
  | 'profile'
  | 'posts'
  | 'comments'
  | 'reactions'
  | 'connections'
  | 'activity'
  | 'milestones';

export const SOCIAL_EXPORT_PLATFORMS: SocialExportPlatform[] = [
  'linkedin',
  'instagram',
  'facebook',
  'youtube',
  'threads',
  'x',
];

export const MANDATORY_SOCIAL_PLATFORMS: SocialExportPlatform[] = ['linkedin', 'instagram'];

export const SOCIAL_DATA_CATEGORIES: SocialDataCategory[] = [
  'profile',
  'posts',
  'comments',
  'reactions',
  'connections',
  'activity',
  'milestones',
];

// Strict archive security limits to prevent path traversal and ZIP bombs
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 250;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 45 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 100;

export interface SocialPlatformMeta {
  platform: SocialExportPlatform;
  name: string;
  required: boolean;
  acceptedFormats: string[];
  exportGuideSteps: string[];
  keyFiles: string[];
  laneNote: string;
  color: string;
}

export const SOCIAL_PLATFORM_CATALOG: Record<SocialExportPlatform, SocialPlatformMeta> = {
  linkedin: {
    platform: 'linkedin',
    name: 'LinkedIn',
    required: true,
    acceptedFormats: ['ZIP', 'CSV', 'JSON', 'HTML', 'PDF'],
    exportGuideSteps: [
      'Open LinkedIn Settings & Privacy → Data privacy → Get a copy of your data.',
      'Select Profile, Positions, Education, Shares, Comments, Reactions, and Connections.',
      'Download the ZIP archive or save your profile as PDF and upload it here.',
    ],
    keyFiles: ['Profile.csv', 'Positions.csv', 'Education.csv', 'Shares.csv', 'Comments.csv', 'Reactions.csv', 'Connections.csv'],
    laneNote: 'Career timeline, publishing themes & public positioning',
    color: '#0A66C2',
  },
  instagram: {
    platform: 'instagram',
    name: 'Instagram',
    required: true,
    acceptedFormats: ['ZIP', 'JSON', 'CSV', 'HTML', 'PDF'],
    exportGuideSteps: [
      'Open Instagram → Settings → Accounts Center → Your information and permissions → Export your information.',
      'Choose "Download to device", select JSON format (preferred) or HTML, and choose your date range.',
      'Upload the downloaded ZIP archive or individual JSON files (posts, comments, likes, followers).',
    ],
    keyFiles: ['posts_1.json', 'reels.json', 'stories.json', 'post_comments_1.json', 'liked_posts.json', 'followers_1.json'],
    laneNote: 'Visual identity, public narrative vs. private reality',
    color: '#E1306C',
  },
  facebook: {
    platform: 'facebook',
    name: 'Facebook',
    required: false,
    acceptedFormats: ['ZIP', 'JSON', 'CSV', 'HTML', 'PDF'],
    exportGuideSteps: [
      'Open Facebook → Settings & Privacy → Accounts Center → Download your information.',
      'Select Posts, Comments and reactions, Friends, Events, and Profile information in JSON format.',
      'Upload the downloaded ZIP or individual JSON/HTML export files.',
    ],
    keyFiles: ['your_posts_1.json', 'comments.json', 'likes_and_reactions_1.json', 'friends.json', 'your_events.json'],
    laneNote: 'Community updates, life events & milestone history',
    color: '#1877F2',
  },
  youtube: {
    platform: 'youtube',
    name: 'YouTube',
    required: false,
    acceptedFormats: ['ZIP', 'JSON', 'CSV', 'HTML', 'PDF'],
    exportGuideSteps: [
      'Go to Google Takeout (takeout.google.com) and select only "YouTube and YouTube Music".',
      'Keep JSON/CSV formats selected for watch history, search history, comments, videos, and subscriptions.',
      'Download the ZIP archive and drop it right here.',
    ],
    keyFiles: ['watch-history.json', 'search-history.json', 'subscriptions.csv', 'comments.csv', 'videos.csv'],
    laneNote: 'Attention patterns, learning interests & publishing log',
    color: '#FF0000',
  },
  threads: {
    platform: 'threads',
    name: 'Threads',
    required: false,
    acceptedFormats: ['ZIP', 'JSON', 'CSV', 'HTML', 'PDF'],
    exportGuideSteps: [
      'Open Threads → Settings → Account → Accounts Center → Download your information.',
      'Select Threads posts, replies, likes, and followers in JSON format.',
      'Upload the ZIP archive or individual JSON/HTML files here.',
    ],
    keyFiles: ['threads_and_replies.json', 'liked_threads.json', 'saved_threads.json', 'followers.json'],
    laneNote: 'Short-form thoughts, hot takes & conversational cadence',
    color: '#111113',
  },
  x: {
    platform: 'x',
    name: 'X (Twitter)',
    required: false,
    acceptedFormats: ['ZIP', 'JSON', 'JS', 'CSV', 'HTML', 'PDF'],
    exportGuideSteps: [
      'Open X → Settings → Your account → Download an archive of your data.',
      'Extract or upload the official ZIP archive (supports data/tweets.js, profile.js, like.js, follower.js).',
      'Note: .js archive files are parsed strictly as JSON data — never executed.',
    ],
    keyFiles: ['data/tweets.js', 'data/profile.js', 'data/like.js', 'data/follower.js', 'data/following.js'],
    laneNote: 'Public threads, replies, curiosity signals & mind shifts',
    color: '#27272A',
  },
};

export function isNonLinkedInSocialPlatform(p: string): p is Exclude<SocialExportPlatform, 'linkedin'> {
  return p === 'instagram' || p === 'facebook' || p === 'youtube' || p === 'threads' || p === 'x';
}

export function isSocialExportPlatform(p: string): p is SocialExportPlatform {
  return p === 'linkedin' || isNonLinkedInSocialPlatform(p);
}

interface ParsedSocialRecord {
  category: SocialDataCategory;
  eventDate: string;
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

export interface SocialFileOutcome {
  platform: Exclude<SocialExportPlatform, 'linkedin'>;
  fileId: number;
  fileName: string;
  status: 'completed' | 'partial' | 'failed' | 'duplicate';
  recordsExtracted: number;
  duplicatesSkipped: number;
  byCategory: Partial<Record<SocialDataCategory, number>>;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  processedFiles: string[];
  unsupportedFiles: string[];
  missingCategories: SocialDataCategory[];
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

function validateFileMagic(
  platform: Exclude<SocialExportPlatform, 'linkedin'>,
  ext: string,
  buffer: Buffer
): { valid: boolean; reason?: string } {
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
    return { valid: true };
  }
  if (ext === 'pdf') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return { valid: false, reason: 'File does not have a valid PDF header.' };
    }
    return { valid: true };
  }
  const allowed = platform === 'x' ? ['csv', 'json', 'js', 'html', 'htm'] : ['csv', 'json', 'html', 'htm'];
  if (!allowed.includes(ext)) {
    return {
      valid: false,
      reason: `Unsupported format (.${ext || 'unknown'}) for ${SOCIAL_PLATFORM_CATALOG[platform].name}. Allowed: ${SOCIAL_PLATFORM_CATALOG[platform].acceptedFormats.join(', ')}.`,
    };
  }
  return { valid: true };
}

/**
 * Meta (Instagram/Facebook/Threads) exports UTF-8 bytes encoded as latin1 escapes.
 * Fix common mojibake strings safely.
 */
function decodeMetaString(input: unknown): string {
  if (typeof input !== 'string') return '';
  if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(input)) return input;
  try {
    return Buffer.from(input, 'latin1').toString('utf8');
  } catch {
    return input;
  }
}

function extractHashtags(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9_]{2,40}/g);
  return matches ? Array.from(new Set(matches.slice(0, 12))) : [];
}

function stripHtmlToLines(html: string): string[] {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6])[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);
}

function parseTimestamp(value: unknown, fallbackYear: number): { date: string; timestamp: string | null } {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1998 && d.getUTCFullYear() <= 2035) {
      return { date: d.toISOString().slice(0, 10), timestamp: d.toISOString() };
    }
  }
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (/^\d{9,13}$/.test(trimmed)) {
      const n = Number(trimmed);
      const ms = trimmed.length >= 13 ? n : n * 1000;
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        return { date: d.toISOString().slice(0, 10), timestamp: d.toISOString() };
      }
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      const d = new Date(parsed);
      if (d.getUTCFullYear() >= 1998 && d.getUTCFullYear() <= 2035) {
        return { date: d.toISOString().slice(0, 10), timestamp: d.toISOString() };
      }
    }
    const normalized = normalizeDate(trimmed, fallbackYear);
    if (normalized) return { date: normalized, timestamp: null };
  }
  return { date: `${fallbackYear}-01-01`, timestamp: null };
}

function parseCsvRows(rawText: string): { headers: string[]; rows: Record<string, string>[] } {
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
      if (row.some((c) => c.length > 0)) allRows.push(row);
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
  if (allRows.length < 2) return { headers: [], rows: [] };
  const headers = allRows[0].map((h, i) => h.trim() || `col_${i + 1}`);
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < allRows.length; i++) {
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

/**
 * Safely extract JSON from X/Twitter archive `.js` files like:
 * `window.YTD.tweets.part0 = [...]`
 * Uses strict prefix stripping + JSON.parse (never eval).
 */
function parseJsonOrXJs(rawText: string, fileName: string): unknown {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  const ext = getExt(fileName);
  if (ext === 'js' || /^window\.YTD\./.test(trimmed)) {
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) throw new Error('Unrecognized X/Twitter JS archive structure.');
    const payload = trimmed.slice(eqIdx + 1).trim().replace(/;\s*$/, '');
    return JSON.parse(payload);
  }
  return JSON.parse(trimmed);
}

function classifyByFilename(platform: Exclude<SocialExportPlatform, 'linkedin'>, lowerPath: string): SocialDataCategory {
  if (/profile|personal_info|account|channels\.csv/.test(lowerPath)) return 'profile';
  if (/comment|repl/.test(lowerPath) && !/threads_and_replies/.test(lowerPath)) return 'comments';
  if (/like|reaction|saved|favorite|watch[-_ ]?history/.test(lowerPath)) return 'reactions';
  if (/follower|following|friend|subscription/.test(lowerPath)) return 'connections';
  if (/search[-_ ]?history|event|group|list|direct[-_ ]?message|activit/.test(lowerPath)) return 'activity';
  if (/post|tweet|thread|reel|stor|video|media|playlist|share/.test(lowerPath)) return 'posts';
  if (platform === 'youtube' && lowerPath.includes('history')) return 'activity';
  return 'activity';
}

function extractMetaStringListEntry(entry: Record<string, unknown>): { value: string; timestamp: unknown; href?: string } {
  const list = Array.isArray(entry.string_list_data) ? entry.string_list_data : [];
  const first = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
  const val = decodeMetaString(first.value || entry.title || entry.name || '');
  const ts = first.timestamp ?? entry.timestamp ?? entry.creation_timestamp;
  const href = typeof first.href === 'string' ? first.href : undefined;
  return { value: val, timestamp: ts, href };
}

function parseMetaJson(
  platform: 'instagram' | 'facebook' | 'threads',
  filePath: string,
  data: unknown,
  defaultYear: number
): ParsedSocialRecord[] {
  const lower = filePath.toLowerCase();
  const baseCat = classifyByFilename(platform, lower);
  const out: ParsedSocialRecord[] = [];
  const push = (
    category: SocialDataCategory,
    tsRaw: unknown,
    title: string,
    description: string,
    idx: number,
    publicUrl?: string,
    rawMeta?: Record<string, unknown>
  ) => {
    const cleanTitle = decodeMetaString(title).replace(/\s+/g, ' ').trim().slice(0, 96);
    const cleanDesc = decodeMetaString(description).trim().slice(0, 800);
    if (!cleanTitle && !cleanDesc) return;
    const { date, timestamp } = parseTimestamp(tsRaw, defaultYear);
    const sourceRecordId = sha256Hex(`${platform}:${filePath}:${category}:${date}:${cleanTitle}:${cleanDesc.slice(0, 80)}:${idx}`).slice(0, 40);
    out.push({
      category,
      eventDate: date,
      eventTimestamp: timestamp,
      title: cleanTitle || `${SOCIAL_PLATFORM_CATALOG[platform].name} ${category}`,
      description: cleanDesc || cleanTitle,
      evidenceRef: `${filePath} #${idx + 1}`,
      evidenceQuote: (cleanDesc || cleanTitle).slice(0, 280),
      sourceFilename: filePath,
      sourceRecordId,
      publicUrl,
      hashtags: extractHashtags(cleanDesc),
      rawMetadata: rawMeta,
    });
  };

  // Unwrap common Meta root keys
  let items: unknown[] = [];
  if (Array.isArray(data)) {
    items = data;
  } else if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const candidateKeys = [
      'text_post_app_text_posts',
      'text_post_app_media_replies',
      'ig_reels_media',
      'ig_stories',
      'comments_media_comments',
      'comments_v2',
      'likes_media_likes',
      'likes_comment_likes',
      'likes_thread_likes',
      'saved_saved_media',
      'relationships_followers',
      'relationships_following',
      'friends_v2',
      'reactions_v2',
      'profile_user',
      'profile_v2',
      'events_v2',
    ];
    for (const k of candidateKeys) {
      if (Array.isArray(obj[k])) {
        items = obj[k] as unknown[];
        break;
      }
    }
    if (items.length === 0) {
      const firstArr = Object.values(obj).find((v) => Array.isArray(v));
      if (Array.isArray(firstArr)) {
        items = firstArr;
      } else {
        // Treat single object (e.g., profile_information.json) as 1 item
        items = [obj];
      }
    }
  }

  // Cap per file to keep DB lean and responsive on massive exports
  const capped = items.slice(0, 350);
  capped.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const item = rawItem as Record<string, unknown>;

    // Instagram/Threads media array posts
    if (Array.isArray(item.media) && item.media.length > 0) {
      const m0 = item.media[0] as Record<string, unknown>;
      const caption = decodeMetaString(item.title || m0.title || '');
      const ts = item.creation_timestamp ?? m0.creation_timestamp ?? m0.taken_at;
      const uri = typeof m0.uri === 'string' ? m0.uri : undefined;
      push(
        baseCat === 'activity' ? 'posts' : baseCat,
        ts,
        caption ? caption.slice(0, 88) : `${SOCIAL_PLATFORM_CATALOG[platform].name} post`,
        caption || `Media item (${uri || filePath})`,
        idx,
        undefined,
        uri ? { mediaUri: uri } : undefined
      );
      return;
    }

    // Instagram comments string_map_data
    if (item.string_map_data && typeof item.string_map_data === 'object') {
      const smd = item.string_map_data as Record<string, Record<string, unknown>>;
      const commentVal = smd.Comment?.value || smd['Media Owner']?.value || smd.Caption?.value || smd.Username?.value || smd.Name?.value || smd.Title?.value;
      const ts = smd.Time?.timestamp ?? smd.Timestamp?.timestamp ?? smd['Date created']?.timestamp ?? item.timestamp;
      if (commentVal) {
        const text = decodeMetaString(commentVal);
        const owner = smd['Media Owner']?.value ? ` on ${decodeMetaString(smd['Media Owner'].value)}` : '';
        push(
          baseCat,
          ts,
          baseCat === 'comments' ? `Comment${owner}` : baseCat === 'profile' ? 'Profile snapshot' : text.slice(0, 88),
          text,
          idx,
          typeof smd.Link?.href === 'string' ? smd.Link.href : undefined
        );
        return;
      }
      // Fallback: join first few string_map_data values
      const pairs = Object.entries(smd)
        .filter(([, v]) => v && typeof v.value === 'string' && String(v.value).trim())
        .slice(0, 6)
        .map(([k, v]) => `${k}: ${decodeMetaString(v.value)}`);
      if (pairs.length > 0) {
        push(baseCat, ts, `${SOCIAL_PLATFORM_CATALOG[platform].name} ${baseCat}`, pairs.join(' · '), idx);
        return;
      }
    }

    // Meta string_list_data (likes, followers, following, saved)
    if (Array.isArray(item.string_list_data)) {
      const parsed = extractMetaStringListEntry(item);
      const label =
        baseCat === 'connections'
          ? `Connection: ${parsed.value || 'account'}`
          : baseCat === 'reactions'
          ? `Liked: ${parsed.value || decodeMetaString(item.title || 'post')}`
          : parsed.value || decodeMetaString(item.title || `${baseCat} item`);
      push(baseCat, parsed.timestamp, label, parsed.value || label, idx, parsed.href);
      return;
    }

    // Facebook posts / reactions / friends
    if (Array.isArray(item.data)) {
      const postEntry = item.data.find((d) => d && typeof d === 'object' && 'post' in (d as Record<string, unknown>)) as
        | { post?: unknown }
        | undefined;
      if (postEntry?.post) {
        const text = decodeMetaString(postEntry.post);
        push(
          'posts',
          item.timestamp,
          text.slice(0, 88),
          text,
          idx,
          undefined,
          typeof item.title === 'string' ? { action: decodeMetaString(item.title) } : undefined
        );
        return;
      }
      const titleText = decodeMetaString(item.title || '');
      if (titleText) {
        push(baseCat, item.timestamp, titleText, titleText, idx);
        return;
      }
    }

    // Generic fallback object with text/title/name
    const text =
      decodeMetaString(item.title) ||
      decodeMetaString(item.caption) ||
      decodeMetaString(item.text) ||
      decodeMetaString(item.comment) ||
      decodeMetaString(item.name) ||
      decodeMetaString(item.value);
    const ts = item.timestamp ?? item.creation_timestamp ?? item.created_at ?? item.date ?? item.start_timestamp;
    if (text) {
      push(baseCat, ts, text.slice(0, 88), text, idx, typeof item.href === 'string' ? item.href : undefined);
    }
  });

  return out;
}

function parseYouTubeJson(filePath: string, data: unknown, defaultYear: number): ParsedSocialRecord[] {
  if (!Array.isArray(data)) return [];
  const lower = filePath.toLowerCase();
  const isSearch = lower.includes('search');
  const out: ParsedSocialRecord[] = [];

  data.slice(0, 350).forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const item = raw as Record<string, unknown>;
    const title = String(item.title || '').replace(/^(Watched|Searched for)\s+/i, '').trim();
    const channel = Array.isArray(item.subtitles) && item.subtitles[0] && typeof item.subtitles[0] === 'object'
      ? String((item.subtitles[0] as Record<string, unknown>).name || '')
      : '';
    const { date, timestamp } = parseTimestamp(item.time, defaultYear);
    if (!title) return;
    const cat: SocialDataCategory = isSearch ? 'activity' : 'reactions';
    const desc = channel ? `${title} — ${channel}` : title;
    const sourceRecordId = sha256Hex(`youtube:${filePath}:${cat}:${date}:${title.slice(0, 80)}:${idx}`).slice(0, 40);
    out.push({
      category: cat,
      eventDate: date,
      eventTimestamp: timestamp,
      title: `${isSearch ? 'Search: ' : 'Watched: '}${title}`.slice(0, 96),
      description: desc.slice(0, 800),
      evidenceRef: `${filePath} #${idx + 1}`,
      evidenceQuote: desc.slice(0, 260),
      sourceFilename: filePath,
      sourceRecordId,
      publicUrl: typeof item.titleUrl === 'string' ? item.titleUrl : undefined,
      rawMetadata: channel ? { channel } : undefined,
    });
  });
  return out;
}

function parseXJson(filePath: string, data: unknown, defaultYear: number): ParsedSocialRecord[] {
  if (!Array.isArray(data)) return [];
  const lower = filePath.toLowerCase();
  const out: ParsedSocialRecord[] = [];

  data.slice(0, 350).forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const wrapper = raw as Record<string, unknown>;

    if (wrapper.tweet && typeof wrapper.tweet === 'object') {
      const tw = wrapper.tweet as Record<string, unknown>;
      const fullText = String(tw.full_text || tw.text || '').trim();
      const isReply = Boolean(tw.in_reply_to_status_id || tw.in_reply_to_screen_name);
      const { date, timestamp } = parseTimestamp(tw.created_at, defaultYear);
      const idStr = String(tw.id_str || tw.id || idx);
      const cat: SocialDataCategory = isReply ? 'comments' : 'posts';
      const sourceRecordId = sha256Hex(`x:tweet:${idStr}`).slice(0, 40);
      if (!fullText) return;
      out.push({
        category: cat,
        eventDate: date,
        eventTimestamp: timestamp,
        title: `${isReply ? 'Reply: ' : ''}${fullText}`.slice(0, 96),
        description: fullText.slice(0, 800),
        evidenceRef: `${filePath} #${idStr}`,
        evidenceQuote: fullText.slice(0, 280),
        sourceFilename: filePath,
        sourceRecordId,
        hashtags: extractHashtags(fullText),
        rawMetadata: {
          favoriteCount: Number(tw.favorite_count) || 0,
          retweetCount: Number(tw.retweet_count) || 0,
          isReply,
        },
      });
      return;
    }

    if (wrapper.like && typeof wrapper.like === 'object') {
      const lk = wrapper.like as Record<string, unknown>;
      const fullText = String(lk.fullText || lk.tweetId || '').trim();
      if (!fullText) return;
      const sourceRecordId = sha256Hex(`x:like:${String(lk.tweetId || idx)}`).slice(0, 40);
      out.push({
        category: 'reactions',
        eventDate: `${defaultYear}-01-01`,
        eventTimestamp: null,
        title: `Liked tweet: ${fullText}`.slice(0, 96),
        description: fullText.slice(0, 800),
        evidenceRef: `${filePath} #${String(lk.tweetId || idx + 1)}`,
        evidenceQuote: fullText.slice(0, 260),
        sourceFilename: filePath,
        sourceRecordId,
        publicUrl: typeof lk.expandedUrl === 'string' ? lk.expandedUrl : undefined,
      });
      return;
    }

    if (wrapper.profile && typeof wrapper.profile === 'object') {
      const prof = wrapper.profile as Record<string, unknown>;
      const desc = (prof.description && typeof prof.description === 'object' ? prof.description : {}) as Record<string, unknown>;
      const bio = String(desc.bio || '').trim();
      const loc = String(desc.location || '').trim();
      const website = String(desc.website || '').trim();
      const text = [bio, loc && `Location: ${loc}`, website && `Web: ${website}`].filter(Boolean).join(' · ');
      if (text) {
        out.push({
          category: 'profile',
          eventDate: `${defaultYear}-01-01`,
          eventTimestamp: null,
          title: 'X profile snapshot',
          description: text.slice(0, 800),
          evidenceRef: `${filePath} #1`,
          evidenceQuote: text.slice(0, 280),
          sourceFilename: filePath,
          sourceRecordId: sha256Hex(`x:profile:${bio}`).slice(0, 40),
        });
      }
      return;
    }

    if (wrapper.follower || wrapper.following) {
      const conn = (wrapper.follower || wrapper.following) as Record<string, unknown>;
      const acctId = String(conn.accountId || idx);
      const kind = wrapper.follower ? 'Follower' : 'Following';
      out.push({
        category: 'connections',
        eventDate: `${defaultYear}-01-01`,
        eventTimestamp: null,
        title: `${kind} account ${acctId}`,
        description: `${kind} link exported from ${filePath}`,
        evidenceRef: `${filePath} #${acctId}`,
        evidenceQuote: `${kind}: ${acctId}`,
        sourceFilename: filePath,
        sourceRecordId: sha256Hex(`x:${kind}:${acctId}`).slice(0, 40),
      });
      return;
    }

    // Fallback generic tweet/object JSON
    const text = String(wrapper.full_text || wrapper.text || wrapper.body || wrapper.caption || wrapper.title || '').trim();
    if (text) {
      const { date, timestamp } = parseTimestamp(wrapper.created_at || wrapper.date || wrapper.timestamp, defaultYear);
      const cat = classifyByFilename('x', lower);
      out.push({
        category: cat,
        eventDate: date,
        eventTimestamp: timestamp,
        title: text.slice(0, 96),
        description: text.slice(0, 800),
        evidenceRef: `${filePath} #${idx + 1}`,
        evidenceQuote: text.slice(0, 280),
        sourceFilename: filePath,
        sourceRecordId: sha256Hex(`x:${filePath}:${date}:${text.slice(0, 80)}:${idx}`).slice(0, 40),
        hashtags: extractHashtags(text),
      });
    }
  });
  return out;
}

function parseGenericCsv(
  platform: Exclude<SocialExportPlatform, 'linkedin'>,
  filePath: string,
  text: string,
  defaultYear: number
): ParsedSocialRecord[] {
  const { headers, rows } = parseCsvRows(text);
  if (rows.length === 0) return [];
  const baseCat = classifyByFilename(platform, filePath.toLowerCase());
  const dateKey = headers.find((h) => /date|time|created|publish|added|timestamp/i.test(h));
  const titleKey = headers.find((h) => /title|name|channel|handle|username|subject|video/i.test(h));
  const textKey = headers.find((h) => /text|caption|content|comment|body|description|message|post/i.test(h));
  const urlKey = headers.find((h) => /url|link|href/i.test(h));

  const out: ParsedSocialRecord[] = [];
  rows.slice(0, 350).forEach((row, idx) => {
    const rawDate = dateKey ? row[dateKey] : '';
    const titleVal = (titleKey ? row[titleKey] : '') || (textKey ? row[textKey] : '') || Object.values(row).find(Boolean) || '';
    const descVal = (textKey ? row[textKey] : '') || Object.entries(row).map(([k, v]) => (v ? `${k}: ${v}` : '')).filter(Boolean).join(' · ');
    if (!titleVal && !descVal) return;
    const { date, timestamp } = parseTimestamp(rawDate, defaultYear);
    out.push({
      category: baseCat,
      eventDate: date,
      eventTimestamp: timestamp,
      title: String(titleVal).slice(0, 96),
      description: String(descVal).slice(0, 800),
      evidenceRef: `${filePath} row ${idx + 2}`,
      evidenceQuote: String(descVal || titleVal).slice(0, 260),
      sourceFilename: filePath,
      sourceRecordId: sha256Hex(`${platform}:csv:${filePath}:${date}:${titleVal.slice(0, 60)}:${idx}`).slice(0, 40),
      publicUrl: urlKey && row[urlKey] ? row[urlKey] : undefined,
      hashtags: extractHashtags(String(descVal)),
    });
  });
  return out;
}

function parseGenericHtml(
  platform: Exclude<SocialExportPlatform, 'linkedin'>,
  filePath: string,
  html: string,
  defaultYear: number
): ParsedSocialRecord[] {
  const lines = stripHtmlToLines(html).filter((l) => l.length >= 12);
  if (lines.length === 0) return [];
  const baseCat = classifyByFilename(platform, filePath.toLowerCase());
  const dateRegex = /\b(\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/i;

  const out: ParsedSocialRecord[] = [];
  let currentDate = `${defaultYear}-01-01`;
  lines.slice(0, 220).forEach((line, idx) => {
    const match = line.match(dateRegex);
    if (match) {
      const parsed = parseTimestamp(match[1], defaultYear);
      currentDate = parsed.date;
    }
    if (line.length < 20 && match) return;
    out.push({
      category: baseCat,
      eventDate: currentDate,
      eventTimestamp: null,
      title: line.slice(0, 96),
      description: line.slice(0, 800),
      evidenceRef: `${filePath} line ${idx + 1}`,
      evidenceQuote: line.slice(0, 260),
      sourceFilename: filePath,
      sourceRecordId: sha256Hex(`${platform}:html:${filePath}:${currentDate}:${line.slice(0, 60)}:${idx}`).slice(0, 40),
      hashtags: extractHashtags(line),
    });
  });
  return out;
}

async function parseSocialPdfWithGemini(
  platform: Exclude<SocialExportPlatform, 'linkedin'>,
  fileName: string,
  buffer: Buffer,
  defaultYear: number
): Promise<ParsedSocialRecord[]> {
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
              enum: ['profile', 'posts', 'comments', 'reactions', 'connections', 'activity', 'milestones'],
            },
            eventDate: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            evidenceQuote: { type: 'string' },
            pageRef: { type: 'string' },
          },
          required: ['category', 'eventDate', 'title', 'description', 'evidenceQuote', 'pageRef'],
        },
      },
    },
    required: ['records'],
  };

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL_ID,
    system_instruction: `Extract ONLY factual, explicitly present ${SOCIAL_PLATFORM_CATALOG[platform].name} export records from this PDF. Do NOT invent metrics, dates, or posts. Use YYYY-MM-DD when a date is shown.`,
    input: [
      {
        type: 'document',
        data: buffer.toString('base64'),
        mime_type: 'application/pdf',
      },
      {
        type: 'text',
        text: `Parse ${SOCIAL_PLATFORM_CATALOG[platform].name} PDF export "${fileName}" into structured records.`,
      },
    ],
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: { type: 'text', mime_type: 'application/json', schema },
  });

  const parsed = parseJsonOutput<{
    records: {
      category: SocialDataCategory;
      eventDate: string;
      title: string;
      description: string;
      evidenceQuote: string;
      pageRef: string;
    }[];
  }>(interaction.output_text);

  return (parsed.records || []).map((r, idx) => {
    const { date, timestamp } = parseTimestamp(r.eventDate, defaultYear);
    return {
      category: r.category,
      eventDate: date,
      eventTimestamp: timestamp,
      title: r.title.slice(0, 96),
      description: r.description.slice(0, 800),
      evidenceRef: `${fileName} · ${r.pageRef || `Section ${idx + 1}`}`,
      evidenceQuote: r.evidenceQuote.slice(0, 280),
      sourceFilename: fileName,
      sourceRecordId: sha256Hex(`${platform}:pdf:${fileName}:${r.category}:${r.title}:${date}:${idx}`).slice(0, 40),
    };
  });
}

function mapSocialCategoryToEventType(cat: SocialDataCategory): string {
  if (cat === 'posts') return 'content_published';
  if (cat === 'profile' || cat === 'milestones') return 'milestone';
  return 'activity_log';
}

function parseSingleDataEntry(
  platform: Exclude<SocialExportPlatform, 'linkedin'>,
  entryPath: string,
  text: string,
  defaultYear: number
): ParsedSocialRecord[] {
  const ext = getExt(entryPath);
  if (ext === 'json' || ext === 'js') {
    const data = parseJsonOrXJs(text, entryPath);
    if (platform === 'instagram' || platform === 'facebook' || platform === 'threads') {
      return parseMetaJson(platform, entryPath, data, defaultYear);
    }
    if (platform === 'youtube') {
      return parseYouTubeJson(entryPath, data, defaultYear);
    }
    return parseXJson(entryPath, data, defaultYear);
  }
  if (ext === 'csv') {
    return parseGenericCsv(platform, entryPath, text, defaultYear);
  }
  if (ext === 'html' || ext === 'htm') {
    return parseGenericHtml(platform, entryPath, text, defaultYear);
  }
  return [];
}

async function persistSocialRecords(params: {
  userId: number;
  platform: Exclude<SocialExportPlatform, 'linkedin'>;
  mode: 'individual' | 'team';
  fileId: number;
  records: ParsedSocialRecord[];
}) {
  let inserted = 0;
  let dupSkipped = 0;
  const byCategory: Partial<Record<SocialDataCategory, number>> = {};
  const dates: string[] = [];
  const lane = params.mode === 'team' ? 'Decisions' : 'Public';

  const existing = await db
    .select({ sourceRecordId: normalizedEvents.sourceRecordId })
    .from(normalizedEvents)
    .where(and(eq(normalizedEvents.userId, params.userId), eq(normalizedEvents.sourcePlatform, params.platform)));
  const existingIds = new Set(existing.map((e) => e.sourceRecordId));

  for (const rec of params.records) {
    if (existingIds.has(rec.sourceRecordId)) {
      dupSkipped++;
      continue;
    }
    existingIds.add(rec.sourceRecordId);
    dates.push(rec.eventDate);
    byCategory[rec.category] = (byCategory[rec.category] ?? 0) + 1;

    const eventUid = sha256Hex(`${params.userId}:${params.platform}:${rec.sourceRecordId}`).slice(0, 32);

    if (rec.category === 'posts') {
      await db
        .insert(socialPosts)
        .values({
          userId: params.userId,
          platform: params.platform,
          platformPostId: rec.sourceRecordId,
          originType: 'imported',
          contentType: `${params.platform}_post`,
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
        sourcePlatform: params.platform,
        sourceRecordId: rec.sourceRecordId,
        originType: 'imported',
        eventType: mapSocialCategoryToEventType(rec.category),
        category: lane,
        eventDate: rec.eventDate,
        eventTimestamp: rec.eventTimestamp,
        title: rec.title,
        description: rec.description,
        metadata: {
          socialCategory: rec.category,
          sourceFilename: rec.sourceFilename,
          fileId: params.fileId,
          publicUrl: rec.publicUrl ?? null,
          raw: rec.rawMetadata ?? {},
        },
        evidenceRef: rec.evidenceRef,
        evidenceQuote: rec.evidenceQuote,
        confidence: 'verified',
        impact: rec.category === 'posts' || rec.category === 'milestones' ? 3 : 2,
        privacyClassification:
          rec.category === 'connections' || rec.category === 'reactions' || rec.category === 'activity'
            ? 'private'
            : 'public',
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

export async function processSocialPlatformImport(params: {
  userId: number;
  platform: Exclude<SocialExportPlatform, 'linkedin'>;
  mode: 'individual' | 'team';
  year: number;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  forceRetryFileId?: number;
}): Promise<SocialFileOutcome> {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._\- ()]/g, '_').slice(0, 120) || `${params.platform}_export`;
  const ext = getExt(safeName);
  const magic = validateFileMagic(params.platform, ext, params.buffer);

  if (!magic.valid) {
    return {
      platform: params.platform,
      fileId: 0,
      fileName: safeName,
      status: 'failed',
      recordsExtracted: 0,
      duplicatesSkipped: 0,
      byCategory: {},
      dateRangeStart: null,
      dateRangeEnd: null,
      processedFiles: [],
      unsupportedFiles: [],
      missingCategories: [...SOCIAL_DATA_CATEGORIES],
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
          eq(importedFiles.sourcePlatform, params.platform),
          eq(importedFiles.sha256Hash, hash)
        )
      );
    if (dupCheck.length > 0 && dupCheck[0].status === 'completed') {
      return {
        platform: params.platform,
        fileId: dupCheck[0].id,
        fileName: safeName,
        status: 'duplicate',
        recordsExtracted: 0,
        duplicatesSkipped: 1,
        byCategory: {},
        dateRangeStart: null,
        dateRangeEnd: null,
        processedFiles: [],
        unsupportedFiles: [],
        missingCategories: [],
        errorMessage: `This exact ${SOCIAL_PLATFORM_CATALOG[params.platform].name} export archive was already imported.`,
      };
    }
  }

  const lane = params.mode === 'team' ? 'Decisions' : 'Public';
  const retainBase64 = params.buffer.length <= 2 * 1024 * 1024 ? params.buffer.toString('base64') : null;

  let fileRecordId: number;
  if (params.forceRetryFileId) {
    fileRecordId = params.forceRetryFileId;
    await db
      .update(importedFiles)
      .set({ status: 'processing', errorMessage: null })
      .where(and(eq(importedFiles.id, fileRecordId), eq(importedFiles.userId, params.userId)));
  } else {
    const [insertedFile] = await db
      .insert(importedFiles)
      .values({
        userId: params.userId,
        fileName: safeName,
        mimeType: params.mimeType || 'application/octet-stream',
        fileSizeBytes: params.buffer.length,
        sha256Hash: hash,
        category: 'social',
        lane,
        sourcePlatform: params.platform,
        privacyClassification: 'public',
        status: 'processing',
        rawPayloadBase64: retainBase64,
      })
      .returning({ id: importedFiles.id });
    fileRecordId = insertedFile.id;
  }

  try {
    const allRecords: ParsedSocialRecord[] = [];
    const processedFiles: string[] = [];
    const unsupportedFiles: string[] = [];

    if (ext === 'zip') {
      const zip = await JSZip.loadAsync(params.buffer);
      const entries = Object.values(zip.files).filter((e) => !e.dir);
      if (entries.length > MAX_ZIP_ENTRIES) {
        throw new Error(`Archive contains ${entries.length} files, exceeding the ${MAX_ZIP_ENTRIES}-file safety limit.`);
      }

      let totalBytes = 0;
      const supportedExts =
        params.platform === 'x' ? ['json', 'js', 'csv', 'html', 'htm'] : ['json', 'csv', 'html', 'htm'];

      for (const entry of entries) {
        const cleanPath = sanitizeZipEntryPath(entry.name);
        if (!cleanPath) continue;

        const entryExt = getExt(cleanPath);
        if (!supportedExts.includes(entryExt)) {
          unsupportedFiles.push(cleanPath);
          continue;
        }

        const entryBuf = await entry.async('nodebuffer');
        if (entryBuf.length > MAX_ENTRY_UNCOMPRESSED_BYTES) {
          unsupportedFiles.push(`${cleanPath} (exceeds size limit)`);
          continue;
        }
        const compressedSize = (entry as unknown as { _data?: { compressedSize?: number } })._data?.compressedSize ?? 0;
        if (compressedSize > 0 && entryBuf.length / compressedSize > MAX_COMPRESSION_RATIO) {
          throw new Error(`Archive entry "${cleanPath}" triggered compression ratio protection.`);
        }
        totalBytes += entryBuf.length;
        if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
          throw new Error(`Archive uncompressed content exceeds the ${MAX_TOTAL_UNCOMPRESSED_BYTES / (1024 * 1024)} MB safety limit.`);
        }

        try {
          const text = entryBuf.toString('utf8');
          const recs = parseSingleDataEntry(params.platform, cleanPath, text, params.year);
          if (recs.length > 0) {
            allRecords.push(...recs);
            processedFiles.push(cleanPath);
          } else {
            unsupportedFiles.push(`${cleanPath} (no recognized rows)`);
          }
        } catch {
          unsupportedFiles.push(`${cleanPath} (parse error)`);
        }
      }
    } else if (ext === 'pdf') {
      const pdfRecs = await parseSocialPdfWithGemini(params.platform, safeName, params.buffer, params.year);
      allRecords.push(...pdfRecs);
      processedFiles.push(safeName);
    } else {
      const text = params.buffer.toString('utf8');
      const recs = parseSingleDataEntry(params.platform, safeName, text, params.year);
      allRecords.push(...recs);
      processedFiles.push(safeName);
    }

    const persisted = await persistSocialRecords({
      userId: params.userId,
      platform: params.platform,
      mode: params.mode,
      fileId: fileRecordId,
      records: allRecords,
    });

    const missingCategories = SOCIAL_DATA_CATEGORIES.filter((c) => !persisted.byCategory[c]);
    const finalStatus: 'completed' | 'partial' | 'failed' =
      persisted.inserted === 0 && persisted.dupSkipped === 0
        ? 'failed'
        : unsupportedFiles.length > 0
        ? 'partial'
        : 'completed';

    const errorMessage =
      finalStatus === 'failed'
        ? `No usable ${SOCIAL_PLATFORM_CATALOG[params.platform].name} records were extracted. Please verify this is an official export file.`
        : null;

    await db
      .update(importedFiles)
      .set({
        status: finalStatus,
        recordCount: persisted.inserted,
        dateRangeStart: persisted.dateRangeStart,
        dateRangeEnd: persisted.dateRangeEnd,
        errorMessage,
        previewExcerpt: allRecords[0]?.evidenceQuote?.slice(0, 220) ?? null,
        extractedSummary: {
          byCategory: persisted.byCategory,
          duplicatesSkipped: persisted.dupSkipped,
          processedFiles,
          unsupportedFiles: unsupportedFiles.slice(0, 25),
          missingCategories,
        },
      })
      .where(and(eq(importedFiles.id, fileRecordId), eq(importedFiles.userId, params.userId)));

    return {
      platform: params.platform,
      fileId: fileRecordId,
      fileName: safeName,
      status: finalStatus,
      recordsExtracted: persisted.inserted,
      duplicatesSkipped: persisted.dupSkipped,
      byCategory: persisted.byCategory,
      dateRangeStart: persisted.dateRangeStart,
      dateRangeEnd: persisted.dateRangeEnd,
      processedFiles,
      unsupportedFiles: unsupportedFiles.slice(0, 25),
      missingCategories,
      errorMessage: errorMessage ?? undefined,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected import error.';
    await db
      .update(importedFiles)
      .set({ status: 'failed', errorMessage: message })
      .where(and(eq(importedFiles.id, fileRecordId), eq(importedFiles.userId, params.userId)));

    return {
      platform: params.platform,
      fileId: fileRecordId,
      fileName: safeName,
      status: 'failed',
      recordsExtracted: 0,
      duplicatesSkipped: 0,
      byCategory: {},
      dateRangeStart: null,
      dateRangeEnd: null,
      processedFiles: [],
      unsupportedFiles: [],
      missingCategories: [...SOCIAL_DATA_CATEGORIES],
      errorMessage: message,
    };
  }
}

export async function getSocialPlatformSummary(
  userId: number,
  platform: Exclude<SocialExportPlatform, 'linkedin'>
) {
  const [files, events, savedAnalysis] = await Promise.all([
    db
      .select({
        id: importedFiles.id,
        fileName: importedFiles.fileName,
        fileSizeBytes: importedFiles.fileSizeBytes,
        status: importedFiles.status,
        recordCount: importedFiles.recordCount,
        dateRangeStart: importedFiles.dateRangeStart,
        dateRangeEnd: importedFiles.dateRangeEnd,
        errorMessage: importedFiles.errorMessage,
        previewExcerpt: importedFiles.previewExcerpt,
        extractedSummary: importedFiles.extractedSummary,
        canRetry: sql<boolean>`${importedFiles.rawPayloadBase64} IS NOT NULL`,
        createdAt: importedFiles.createdAt,
      })
      .from(importedFiles)
      .where(and(eq(importedFiles.userId, userId), eq(importedFiles.sourcePlatform, platform)))
      .orderBy(desc(importedFiles.createdAt)),
    db
      .select()
      .from(normalizedEvents)
      .where(and(eq(normalizedEvents.userId, userId), eq(normalizedEvents.sourcePlatform, platform)))
      .orderBy(desc(normalizedEvents.eventDate)),
    db
      .select()
      .from(reviewAnalyses)
      .where(and(eq(reviewAnalyses.userId, userId), eq(reviewAnalyses.mode, `social_${platform}`)))
      .orderBy(desc(reviewAnalyses.updatedAt))
      .limit(1),
  ]);

  const countsByCategory: Record<SocialDataCategory, number> = {
    profile: 0,
    posts: 0,
    comments: 0,
    reactions: 0,
    connections: 0,
    activity: 0,
    milestones: 0,
  };

  let earliestDate: string | null = null;
  let latestDate: string | null = null;
  for (const ev of events) {
    const meta = (ev.metadata || {}) as { socialCategory?: SocialDataCategory };
    if (meta.socialCategory && meta.socialCategory in countsByCategory) {
      countsByCategory[meta.socialCategory]++;
    }
    if (!earliestDate || ev.eventDate < earliestDate) earliestDate = ev.eventDate;
    if (!latestDate || ev.eventDate > latestDate) latestDate = ev.eventDate;
  }

  const duplicatesSkippedTotal = files.reduce((sum, f) => {
    const s = (f.extractedSummary || {}) as { duplicatesSkipped?: number };
    return sum + (Number(s.duplicatesSkipped) || 0);
  }, 0);

  return {
    platform,
    meta: SOCIAL_PLATFORM_CATALOG[platform],
    files: files.map((f) => ({ ...f, canRetry: Boolean(f.canRetry) })),
    totalRecords: events.length,
    duplicatesSkippedTotal,
    countsByCategory,
    missingCategories: SOCIAL_DATA_CATEGORIES.filter((c) => countsByCategory[c] === 0),
    dateRangeStart: earliestDate,
    dateRangeEnd: latestDate,
    records: events.slice(0, 200).map((e) => ({
      id: e.id,
      eventDate: e.eventDate,
      eventTimestamp: e.eventTimestamp,
      category: ((e.metadata || {}) as { socialCategory?: string }).socialCategory || 'activity',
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

export async function clearSocialPlatformData(userId: number, platform: SocialExportPlatform) {
  if (platform === 'linkedin') {
    await clearAllLinkedInData(userId);
    return;
  }
  await db
    .delete(normalizedEvents)
    .where(and(eq(normalizedEvents.userId, userId), eq(normalizedEvents.sourcePlatform, platform)));
  await db
    .delete(socialPosts)
    .where(and(eq(socialPosts.userId, userId), eq(socialPosts.platform, platform)));
  await db
    .delete(importedFiles)
    .where(and(eq(importedFiles.userId, userId), eq(importedFiles.sourcePlatform, platform)));
  await db
    .delete(reviewAnalyses)
    .where(and(eq(reviewAnalyses.userId, userId), eq(reviewAnalyses.mode, `social_${platform}`)));
}

export async function getSocialHubOverview(userId: number) {
  const [li, ig, fb, yt, th, xData] = await Promise.all([
    getLinkedInSummary(userId),
    getSocialPlatformSummary(userId, 'instagram'),
    getSocialPlatformSummary(userId, 'facebook'),
    getSocialPlatformSummary(userId, 'youtube'),
    getSocialPlatformSummary(userId, 'threads'),
    getSocialPlatformSummary(userId, 'x'),
  ]);

  const byPlatform = {
    linkedin: {
      ...SOCIAL_PLATFORM_CATALOG.linkedin,
      totalRecords: li.totalRecords,
      filesCount: li.files.length,
      failedFiles: li.files.filter((f) => f.status === 'failed').length,
      dateRangeStart: li.dateRangeStart,
      dateRangeEnd: li.dateRangeEnd,
      hasAnalysis: Boolean(li.analysis),
      isComplete: li.totalRecords > 0,
    },
    instagram: {
      ...SOCIAL_PLATFORM_CATALOG.instagram,
      totalRecords: ig.totalRecords,
      filesCount: ig.files.length,
      failedFiles: ig.files.filter((f) => f.status === 'failed').length,
      dateRangeStart: ig.dateRangeStart,
      dateRangeEnd: ig.dateRangeEnd,
      hasAnalysis: Boolean(ig.analysis),
      isComplete: ig.totalRecords > 0,
    },
    facebook: {
      ...SOCIAL_PLATFORM_CATALOG.facebook,
      totalRecords: fb.totalRecords,
      filesCount: fb.files.length,
      failedFiles: fb.files.filter((f) => f.status === 'failed').length,
      dateRangeStart: fb.dateRangeStart,
      dateRangeEnd: fb.dateRangeEnd,
      hasAnalysis: Boolean(fb.analysis),
      isComplete: fb.totalRecords > 0,
    },
    youtube: {
      ...SOCIAL_PLATFORM_CATALOG.youtube,
      totalRecords: yt.totalRecords,
      filesCount: yt.files.length,
      failedFiles: yt.files.filter((f) => f.status === 'failed').length,
      dateRangeStart: yt.dateRangeStart,
      dateRangeEnd: yt.dateRangeEnd,
      hasAnalysis: Boolean(yt.analysis),
      isComplete: yt.totalRecords > 0,
    },
    threads: {
      ...SOCIAL_PLATFORM_CATALOG.threads,
      totalRecords: th.totalRecords,
      filesCount: th.files.length,
      failedFiles: th.files.filter((f) => f.status === 'failed').length,
      dateRangeStart: th.dateRangeStart,
      dateRangeEnd: th.dateRangeEnd,
      hasAnalysis: Boolean(th.analysis),
      isComplete: th.totalRecords > 0,
    },
    x: {
      ...SOCIAL_PLATFORM_CATALOG.x,
      totalRecords: xData.totalRecords,
      filesCount: xData.files.length,
      failedFiles: xData.files.filter((f) => f.status === 'failed').length,
      dateRangeStart: xData.dateRangeStart,
      dateRangeEnd: xData.dateRangeEnd,
      hasAnalysis: Boolean(xData.analysis),
      isComplete: xData.totalRecords > 0,
    },
  };

  const platforms = SOCIAL_EXPORT_PLATFORMS.map((p) => byPlatform[p]);
  const missingMandatoryPlatforms = MANDATORY_SOCIAL_PLATFORMS.filter((p) => !byPlatform[p].isComplete);

  return {
    platforms,
    mandatoryTotal: MANDATORY_SOCIAL_PLATFORMS.length,
    mandatoryComplete: MANDATORY_SOCIAL_PLATFORMS.length - missingMandatoryPlatforms.length,
    missingMandatoryPlatforms,
    totalSocialRecords: platforms.reduce((sum, p) => sum + p.totalRecords, 0),
    totalSocialFiles: platforms.reduce((sum, p) => sum + p.filesCount, 0),
  };
}

export async function generateSocialPlatformAnalysis(
  userId: number,
  platform: Exclude<SocialExportPlatform, 'linkedin'>,
  year: number
) {
  const summary = await getSocialPlatformSummary(userId, platform);
  if (summary.totalRecords === 0) {
    throw new Error(`No imported ${SOCIAL_PLATFORM_CATALOG[platform].name} records found yet. Upload an export archive first.`);
  }

  const ai = getAiClient();
  const schema = {
    type: 'object',
    properties: {
      summary: {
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
      activityBreakdown: {
        type: 'object',
        properties: {
          totalPosts: { type: 'integer' },
          totalComments: { type: 'integer' },
          totalReactions: { type: 'integer' },
          peakPeriod: { type: 'string' },
          cadenceNote: { type: 'string' },
        },
        required: ['totalPosts', 'totalComments', 'totalReactions', 'peakPeriod', 'cadenceNote'],
      },
      recurringThemes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            theme: { type: 'string' },
            detail: { type: 'string' },
            confidence: { type: 'string', enum: ['strong', 'weak', 'guess'] },
            evidenceRefs: { type: 'array', items: { type: 'string' } },
          },
          required: ['theme', 'detail', 'confidence', 'evidenceRefs'],
        },
      },
      notablePatterns: {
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
      recommendations: {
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
    required: ['summary', 'activityBreakdown', 'recurringThemes', 'notablePatterns', 'recommendations'],
  };

  const compact = summary.records.slice(0, 150).map((r) => ({
    date: r.eventDate,
    category: r.category,
    title: r.title,
    desc: r.description.slice(0, 260),
    evidenceRef: r.evidenceRef,
  }));

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL_ID,
    system_instruction: `You are Lifemaxxing AI analyzing ONLY verified user-imported ${SOCIAL_PLATFORM_CATALOG[platform].name} export records for year ${year}.
RULES:
1. Clearly separate verifiedFacts (directly present in uploaded records) from AI-generated interpretations.
2. Never invent follower counts, engagement numbers, missing dates, or moods.
3. Missing categories: [${summary.missingCategories.join(', ') || 'none'}]. Acknowledge them plainly.
4. Cite exact evidenceRef values from the input.`,
    input: `Category Counts: ${JSON.stringify(summary.countsByCategory)}\nDate Range: ${summary.dateRangeStart || 'unknown'} to ${summary.dateRangeEnd || 'unknown'}\nImported Records (${compact.length}):\n${JSON.stringify(compact)}`,
    generation_config: { thinking_level: 'medium' },
    store: false,
    response_format: { type: 'text', mime_type: 'application/json', schema },
  });

  const analysis = {
    generatedAt: new Date().toISOString(),
    year,
    platform,
    totalRecordsAnalyzed: compact.length,
    originLabel: `Imported ${SOCIAL_PLATFORM_CATALOG[platform].name} Export Archive (No Sign-in)`,
    ...parseJsonOutput<Record<string, unknown>>(interaction.output_text),
  };

  await db
    .insert(reviewAnalyses)
    .values({
      userId,
      mode: `social_${platform}`,
      year,
      ownerLabel: `${SOCIAL_PLATFORM_CATALOG[platform].name} Archive Review`,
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
