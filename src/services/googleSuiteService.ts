import JSZip from 'jszip';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  importedFiles,
  normalizedEvents,
  socialConnections,
  socialSyncLogs,
} from '../db/schema.ts';
import { sha256Hex } from './crypto.ts';

export type GoogleServiceKey = 'drive' | 'tasks' | 'calendar' | 'photos' | 'gmail';

export type GoogleSourcePlatform =
  | 'google_drive'
  | 'google_tasks'
  | 'google_calendar'
  | 'google_photos'
  | 'gmail';

export const GOOGLE_SERVICE_PLATFORM: Record<GoogleServiceKey, GoogleSourcePlatform> = {
  drive: 'google_drive',
  tasks: 'google_tasks',
  calendar: 'google_calendar',
  photos: 'google_photos',
  gmail: 'gmail',
};

export interface GoogleServiceMeta {
  key: GoogleServiceKey;
  platform: GoogleSourcePlatform;
  name: string;
  lane: string;
  description: string;
  scopeLabel: string;
  supportsTakeout?: boolean;
}

export const GOOGLE_SERVICE_CATALOG: GoogleServiceMeta[] = [
  {
    key: 'drive',
    platform: 'google_drive',
    name: 'Google Drive',
    lane: 'Work',
    description: 'Files, Docs, Sheets, and Decks created or updated during the year.',
    scopeLabel: 'Read-only file metadata',
  },
  {
    key: 'tasks',
    platform: 'google_tasks',
    name: 'Google Tasks',
    lane: 'Work',
    description: 'All task lists, completed wins, due dates, and open carryover items.',
    scopeLabel: 'Read-only task lists',
  },
  {
    key: 'calendar',
    platform: 'google_calendar',
    name: 'Google Calendar',
    lane: 'Life',
    description: 'Events, meetings, trips, milestones, and time-load distribution.',
    scopeLabel: 'Read-only primary calendar',
  },
  {
    key: 'photos',
    platform: 'google_photos',
    name: 'Google Photos',
    lane: 'Life',
    description: 'Select photos via Google Photos Picker or upload a Google Takeout ZIP archive.',
    scopeLabel: 'Selected items only (Picker)',
    supportsTakeout: true,
  },
  {
    key: 'gmail',
    platform: 'gmail',
    name: 'Gmail',
    lane: 'Work',
    description: 'Email metadata only (subjects, senders, dates, snippets) — never full bodies.',
    scopeLabel: 'Read-only message metadata',
  },
];

export function isGoogleServiceKey(val: string): val is GoogleServiceKey {
  return val === 'drive' || val === 'tasks' || val === 'calendar' || val === 'photos' || val === 'gmail';
}

const MAX_TAKEOUT_BYTES = 25 * 1024 * 1024;
const MAX_TAKEOUT_ENTRIES = 400;
const MAX_ENTRY_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 45 * 1024 * 1024;
const MAX_RATIO = 100;

function sanitizeZipPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0')) return null;
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (normalized.startsWith('/') || normalized.startsWith('~')) return null;
  const segments = normalized.split('/');
  if (segments.some((s) => s === '..')) return null;
  if (normalized.startsWith('__MACOSX') || segments.some((s) => s.startsWith('.'))) return null;
  return normalized;
}

async function upsertGoogleConnection(params: {
  userId: number;
  platform: GoogleSourcePlatform;
  accountName: string;
  accountEmail?: string;
}) {
  const existing = await db
    .select()
    .from(socialConnections)
    .where(
      and(
        eq(socialConnections.userId, params.userId),
        eq(socialConnections.platform, params.platform)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(socialConnections)
      .set({
        accountName: params.accountName,
        accountHandle: params.accountEmail ?? existing[0].accountHandle,
        status: 'connected',
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(socialConnections.id, existing[0].id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(socialConnections)
    .values({
      userId: params.userId,
      platform: params.platform,
      externalAccountId: `${params.platform}:${params.userId}`,
      accountName: params.accountName,
      accountHandle: params.accountEmail ?? null,
      accountType: 'personal',
      status: 'connected',
      backfillStatus: 'pending',
    })
    .returning();
  return created;
}

async function finalizeGoogleSync(params: {
  userId: number;
  connId: number;
  platform: GoogleSourcePlatform;
  fetched: number;
  dates: string[];
  message: string;
  errorMessage?: string;
  syncType?: 'backfill' | 'picker' | 'takeout';
}) {
  const sorted = [...params.dates].sort();
  const status = params.errorMessage
    ? params.fetched > 0
      ? 'partially_available'
      : 'failed'
    : 'connected';

  await db
    .update(socialConnections)
    .set({
      status,
      backfillStatus: params.fetched > 0 ? 'completed' : 'partial',
      postsCount: params.fetched,
      coverageStart: sorted[0] ?? null,
      coverageEnd: sorted[sorted.length - 1] ?? null,
      lastSyncAt: new Date(),
      lastError: params.errorMessage ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(socialConnections.id, params.connId), eq(socialConnections.userId, params.userId)));

  await db.insert(socialSyncLogs).values({
    userId: params.userId,
    connectionId: params.connId,
    platform: params.platform,
    syncType: params.syncType ?? 'backfill',
    status: params.errorMessage ? (params.fetched > 0 ? 'partial' : 'failed') : 'succeeded',
    recordsFetched: params.fetched,
    message: params.errorMessage ? `${params.message} (${params.errorMessage})` : params.message,
    finishedAt: new Date(),
  });
}

function throwGoogleHttpError(serviceLabel: string, status: number, bodyText?: string): never {
  if (status === 401) {
    throw Object.assign(new Error(`${serviceLabel} authorization expired. Please re-authorize this card.`), {
      statusCode: 401,
    });
  }
  if (status === 403) {
    const raw = bodyText || '';
    if (raw.includes('SERVICE_DISABLED') || raw.includes('accessNotConfigured')) {
      throw Object.assign(
        new Error(`${serviceLabel} API is not enabled on the Google Cloud project yet. Enable it in Cloud Console and try again.`),
        { statusCode: 403 }
      );
    }
    throw Object.assign(
      new Error(`${serviceLabel} permission was denied. Please re-authorize this card and keep the read-only permission checkbox checked.`),
      { statusCode: 403 }
    );
  }
  throw new Error(`${serviceLabel} returned HTTP ${status}${bodyText ? `: ${bodyText.slice(0, 140)}` : ''}`);
}

export async function syncGoogleDrive(params: {
  userId: number;
  accessToken: string;
  year: number;
  accountEmail?: string;
}) {
  const conn = await upsertGoogleConnection({
    userId: params.userId,
    platform: 'google_drive',
    accountName: params.accountEmail || 'Google Drive',
    accountEmail: params.accountEmail,
  });

  const headers = { Authorization: `Bearer ${params.accessToken}` };
  const timeMin = `${params.year}-01-01T00:00:00Z`;
  const timeMax = `${params.year}-12-31T23:59:59Z`;
  const q = `modifiedTime >= '${timeMin}' and modifiedTime <= '${timeMax}' and trashed = false`;

  let pageToken: string | undefined;
  let fetched = 0;
  const dates: string[] = [];

  try {
    do {
      const url = new URL('https://www.googleapis.com/drive/v3/files');
      url.searchParams.set('q', q);
      url.searchParams.set('pageSize', '100');
      url.searchParams.set('orderBy', 'modifiedTime desc');
      url.searchParams.set('supportsAllDrives', 'true');
      url.searchParams.set('includeItemsFromAllDrives', 'true');
      url.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType,modifiedTime,createdTime,webViewLink,owners(displayName))');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const res = await fetch(url.toString(), { headers });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throwGoogleHttpError('Google Drive', res.status, text);
      }
      const data = (await res.json()) as {
        nextPageToken?: string;
        files?: {
          id: string;
          name: string;
          mimeType: string;
          modifiedTime?: string;
          createdTime?: string;
          webViewLink?: string;
        }[];
      };

      for (const f of data.files ?? []) {
        const dt = (f.modifiedTime || f.createdTime || `${params.year}-01-01`).slice(0, 10);
        dates.push(dt);
        const typeShort = f.mimeType?.split('.').pop()?.split('/').pop() || 'file';
        const eventUid = sha256Hex(`${params.userId}:google_drive:${f.id}`).slice(0, 32);

        await db
          .insert(normalizedEvents)
          .values({
            eventUid,
            userId: params.userId,
            mode: 'individual',
            sourcePlatform: 'google_drive',
            sourceRecordId: f.id,
            originType: 'live_api',
            eventType: 'document',
            category: 'Work',
            eventDate: dt,
            eventTimestamp: f.modifiedTime || f.createdTime || dt,
            title: (f.name || 'Drive file').slice(0, 96),
            description: `Google Drive ${typeShort} updated on ${dt}.`,
            metadata: { webViewLink: f.webViewLink ?? null, mimeType: f.mimeType },
            evidenceRef: f.webViewLink || `Google Drive · ${f.name}`,
            evidenceQuote: `${dt} | ${f.name} (${typeShort})`.slice(0, 260),
            confidence: 'verified',
            impact: 2,
            privacyClassification: 'private',
            verificationStatus: 'verified',
          })
          .onConflictDoNothing();
        fetched++;
      }

      pageToken = data.nextPageToken;
    } while (pageToken && fetched < 200);

    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_drive',
      fetched,
      dates,
      message: `Synced ${fetched} Drive file(s) from ${params.year}.`,
    });
    return { service: 'drive', fetched, dates };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Drive sync failed.';
    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_drive',
      fetched,
      dates,
      message: `Drive sync stopped at ${fetched} item(s).`,
      errorMessage: msg,
    });
    throw err;
  }
}

export async function syncGoogleTasks(params: {
  userId: number;
  accessToken: string;
  year: number;
  accountEmail?: string;
}) {
  const conn = await upsertGoogleConnection({
    userId: params.userId,
    platform: 'google_tasks',
    accountName: params.accountEmail || 'Google Tasks',
    accountEmail: params.accountEmail,
  });

  const headers = { Authorization: `Bearer ${params.accessToken}` };
  let fetched = 0;
  const dates: string[] = [];

  try {
    const listsRes = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=50', { headers });
    if (!listsRes.ok) {
      const text = await listsRes.text().catch(() => '');
      throwGoogleHttpError('Google Tasks', listsRes.status, text);
    }
    const listsData = (await listsRes.json()) as { items?: { id: string; title?: string }[] };
    const lists = listsData.items ?? [];

    for (const list of lists) {
      let pageToken: string | undefined;
      const listTitle = list.title || 'Tasks';

      do {
        const url = new URL(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(list.id)}/tasks`);
        url.searchParams.set('showCompleted', 'true');
        url.searchParams.set('showHidden', 'true');
        url.searchParams.set('maxResults', '100');
        if (pageToken) url.searchParams.set('pageToken', pageToken);

        const taskRes = await fetch(url.toString(), { headers });
        if (!taskRes.ok) break;
        const taskData = (await taskRes.json()) as {
          nextPageToken?: string;
          items?: {
            id: string;
            title?: string;
            notes?: string;
            status?: string;
            due?: string;
            completed?: string;
            updated?: string;
          }[];
        };

        for (const t of taskData.items ?? []) {
          const rawDate = t.completed || t.due || t.updated || '';
          if (!rawDate) continue;
          const dt = rawDate.slice(0, 10);
          if (!dt.startsWith(`${params.year}-`)) continue;

          dates.push(dt);
          const isDone = t.status === 'completed';
          const title = (t.title || 'Task').slice(0, 96);
          const statusLabel = isDone ? 'Completed' : 'Open';
          const eventUid = sha256Hex(`${params.userId}:google_tasks:${list.id}:${t.id}`).slice(0, 32);

          await db
            .insert(normalizedEvents)
            .values({
              eventUid,
              userId: params.userId,
              mode: 'individual',
              sourcePlatform: 'google_tasks',
              sourceRecordId: `${list.id}:${t.id}`,
              originType: 'live_api',
              eventType: 'activity_log',
              category: 'Work',
              eventDate: dt,
              eventTimestamp: rawDate,
              title: `[${statusLabel}] ${title}`.slice(0, 96),
              description: `${listTitle} — ${statusLabel}${t.notes ? `: ${t.notes.slice(0, 300)}` : ''}`,
              metadata: { listTitle, status: t.status || 'needsAction', due: t.due ?? null, completed: t.completed ?? null },
              evidenceRef: `Google Tasks · ${listTitle}`,
              evidenceQuote: `${dt} | ${listTitle}: ${title} (${statusLabel})`.slice(0, 260),
              confidence: 'verified',
              impact: isDone ? 2 : 1,
              privacyClassification: 'private',
              verificationStatus: 'verified',
            })
            .onConflictDoNothing();
          fetched++;
          if (fetched >= 250) break;
        }
        pageToken = taskData.nextPageToken;
      } while (pageToken && fetched < 250);
    }

    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_tasks',
      fetched,
      dates,
      message: `Synced ${fetched} task(s) across ${lists.length} list(s) for ${params.year}.`,
    });
    return { service: 'tasks', fetched, listCount: lists.length, dates };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Tasks sync failed.';
    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_tasks',
      fetched,
      dates,
      message: `Tasks sync stopped at ${fetched} item(s).`,
      errorMessage: msg,
    });
    throw err;
  }
}

export async function syncGoogleCalendar(params: {
  userId: number;
  accessToken: string;
  year: number;
  accountEmail?: string;
}) {
  const conn = await upsertGoogleConnection({
    userId: params.userId,
    platform: 'google_calendar',
    accountName: params.accountEmail || 'Google Calendar',
    accountEmail: params.accountEmail,
  });

  const headers = { Authorization: `Bearer ${params.accessToken}` };
  const timeMin = `${params.year}-01-01T00:00:00Z`;
  const timeMax = `${params.year}-12-31T23:59:59Z`;

  let pageToken: string | undefined;
  let fetched = 0;
  const dates: string[] = [];

  try {
    do {
      const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
      url.searchParams.set('timeMin', timeMin);
      url.searchParams.set('timeMax', timeMax);
      url.searchParams.set('singleEvents', 'true');
      url.searchParams.set('orderBy', 'startTime');
      url.searchParams.set('maxResults', '125');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const res = await fetch(url.toString(), { headers });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throwGoogleHttpError('Google Calendar', res.status, text);
      }
      const data = (await res.json()) as {
        nextPageToken?: string;
        items?: {
          id: string;
          summary?: string;
          description?: string;
          location?: string;
          start?: { date?: string; dateTime?: string };
          end?: { date?: string; dateTime?: string };
          htmlLink?: string;
        }[];
      };

      for (const ev of data.items ?? []) {
        const dt = (ev.start?.dateTime || ev.start?.date || `${params.year}-01-01`).slice(0, 10);
        dates.push(dt);
        const title = (ev.summary || 'Calendar event').slice(0, 96);
        const eventUid = sha256Hex(`${params.userId}:google_calendar:${ev.id}`).slice(0, 32);

        await db
          .insert(normalizedEvents)
          .values({
            eventUid,
            userId: params.userId,
            mode: 'individual',
            sourcePlatform: 'google_calendar',
            sourceRecordId: ev.id,
            originType: 'live_api',
            eventType: 'calendar_event',
            category: 'Life',
            eventDate: dt,
            eventTimestamp: ev.start?.dateTime || ev.start?.date || dt,
            title,
            description: [ev.location && `Location: ${ev.location}`, ev.description].filter(Boolean).join(' · ').slice(0, 500) || `Calendar event on ${dt}.`,
            metadata: { htmlLink: ev.htmlLink ?? null, location: ev.location ?? null },
            evidenceRef: ev.htmlLink || `Google Calendar · ${ev.id}`,
            evidenceQuote: `${dt} | ${title}`.slice(0, 260),
            confidence: 'verified',
            impact: 2,
            privacyClassification: 'private',
            verificationStatus: 'verified',
          })
          .onConflictDoNothing();
        fetched++;
      }

      pageToken = data.nextPageToken;
    } while (pageToken && fetched < 250);

    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_calendar',
      fetched,
      dates,
      message: `Synced ${fetched} calendar event(s) for ${params.year}.`,
    });
    return { service: 'calendar', fetched, dates };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Calendar sync failed.';
    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_calendar',
      fetched,
      dates,
      message: `Calendar sync stopped at ${fetched} event(s).`,
      errorMessage: msg,
    });
    throw err;
  }
}

export async function syncGmailMetadata(params: {
  userId: number;
  accessToken: string;
  year: number;
  accountEmail?: string;
}) {
  const conn = await upsertGoogleConnection({
    userId: params.userId,
    platform: 'gmail',
    accountName: params.accountEmail || 'Gmail',
    accountEmail: params.accountEmail,
  });

  const headers = { Authorization: `Bearer ${params.accessToken}` };
  const query = `after:${params.year}/01/01 before:${params.year + 1}/01/01`;
  let fetched = 0;
  const dates: string[] = [];

  try {
    const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=60`;
    const listRes = await fetch(listUrl, { headers });
    if (!listRes.ok) {
      const text = await listRes.text().catch(() => '');
      throwGoogleHttpError('Gmail', listRes.status, text);
    }
    const listJson = (await listRes.json()) as { messages?: { id: string }[] };
    const messageIds = (listJson.messages ?? []).slice(0, 60);

    for (const m of messageIds) {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          m.id
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers }
      );
      if (!msgRes.ok) continue;
      const msgJson = (await msgRes.json()) as {
        internalDate?: string;
        snippet?: string;
        payload?: { headers?: { name: string; value: string }[] };
      };
      const getHdr = (name: string) =>
        msgJson.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      const subject = getHdr('Subject') || '(No subject)';
      const from = getHdr('From');
      const tsMs = Number(msgJson.internalDate);
      const dt = Number.isFinite(tsMs) ? new Date(tsMs).toISOString().slice(0, 10) : `${params.year}-01-01`;
      dates.push(dt);
      const eventUid = sha256Hex(`${params.userId}:gmail:${m.id}`).slice(0, 32);

      await db
        .insert(normalizedEvents)
        .values({
          eventUid,
          userId: params.userId,
          mode: 'individual',
          sourcePlatform: 'gmail',
          sourceRecordId: m.id,
          originType: 'live_api',
          eventType: 'email_thread',
          category: 'Work',
          eventDate: dt,
          eventTimestamp: Number.isFinite(tsMs) ? new Date(tsMs).toISOString() : dt,
          title: subject.slice(0, 96),
          description: `From ${from} — ${(msgJson.snippet || '').slice(0, 260)}`,
          metadata: { from },
          evidenceRef: `Gmail · ${m.id}`,
          evidenceQuote: `${dt} | Subject: ${subject} | From: ${from}`.slice(0, 260),
          confidence: 'verified',
          impact: 2,
          privacyClassification: 'private',
          verificationStatus: 'verified',
        })
        .onConflictDoNothing();
      fetched++;
    }

    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'gmail',
      fetched,
      dates,
      message: `Synced ${fetched} email metadata thread(s) for ${params.year}.`,
    });
    return { service: 'gmail', fetched, dates };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gmail sync failed.';
    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'gmail',
      fetched,
      dates,
      message: `Gmail sync stopped at ${fetched} thread(s).`,
      errorMessage: msg,
    });
    throw err;
  }
}

// ---------- Google Photos Picker API (Supported 2025/2026 replacement for photoslibrary.readonly) ----------
export async function createPhotosPickerSession(accessToken: string) {
  const res = await fetch('https://photospicker.googleapis.com/v1/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throwGoogleHttpError('Google Photos Picker', res.status, text);
  }
  return (await res.json()) as {
    id: string;
    pickerUri: string;
    mediaItemsSet?: boolean;
    pollingConfig?: { pollInterval?: string; timeoutIn?: string };
  };
}

export async function getPhotosPickerSession(accessToken: string, sessionId: string) {
  const res = await fetch(`https://photospicker.googleapis.com/v1/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throwGoogleHttpError('Google Photos Picker', res.status, text);
  }
  return (await res.json()) as {
    id: string;
    pickerUri: string;
    mediaItemsSet?: boolean;
  };
}

export async function ingestPhotosPickerSession(params: {
  userId: number;
  accessToken: string;
  sessionId: string;
  year: number;
  accountEmail?: string;
}) {
  const conn = await upsertGoogleConnection({
    userId: params.userId,
    platform: 'google_photos',
    accountName: params.accountEmail || 'Google Photos',
    accountEmail: params.accountEmail,
  });

  const headers = { Authorization: `Bearer ${params.accessToken}` };
  let pageToken: string | undefined;
  let fetched = 0;
  const dates: string[] = [];

  try {
    do {
      const url = new URL('https://photospicker.googleapis.com/v1/mediaItems');
      url.searchParams.set('sessionId', params.sessionId);
      url.searchParams.set('pageSize', '100');
      if (pageToken) url.searchParams.set('pageToken', pageToken);

      const res = await fetch(url.toString(), { headers });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throwGoogleHttpError('Google Photos Picker', res.status, text);
      }
      const data = (await res.json()) as {
        nextPageToken?: string;
        mediaItems?: {
          id: string;
          createTime?: string;
          type?: string;
          mediaFile?: {
            filename?: string;
            mimeType?: string;
            mediaFileMetadata?: {
              width?: number;
              height?: number;
              cameraMake?: string;
              cameraModel?: string;
            };
          };
        }[];
      };

      for (const item of data.mediaItems ?? []) {
        const dt = (item.createTime || `${params.year}-01-01`).slice(0, 10);
        dates.push(dt);
        const filename = item.mediaFile?.filename || `Photo ${item.id.slice(0, 8)}`;
        const mime = item.mediaFile?.mimeType || 'image/jpeg';
        const meta = item.mediaFile?.mediaFileMetadata;
        const cam = [meta?.cameraMake, meta?.cameraModel].filter(Boolean).join(' ');
        const eventUid = sha256Hex(`${params.userId}:google_photos:${item.id}`).slice(0, 32);

        await db
          .insert(normalizedEvents)
          .values({
            eventUid,
            userId: params.userId,
            mode: 'individual',
            sourcePlatform: 'google_photos',
            sourceRecordId: item.id,
            originType: 'live_api',
            eventType: 'photo_memory',
            category: 'Life',
            eventDate: dt,
            eventTimestamp: item.createTime || dt,
            title: `Photo: ${filename}`.slice(0, 96),
            description: `Selected via Google Photos Picker (${mime}${cam ? ` · ${cam}` : ''}).`,
            metadata: { filename, mimeType: mime, width: meta?.width ?? null, height: meta?.height ?? null, camera: cam || null },
            evidenceRef: `Google Photos Picker · ${filename}`,
            evidenceQuote: `${dt} | ${filename} (${mime})`.slice(0, 260),
            confidence: 'verified',
            impact: 2,
            privacyClassification: 'private',
            verificationStatus: 'verified',
          })
          .onConflictDoNothing();
        fetched++;
      }

      pageToken = data.nextPageToken;
    } while (pageToken && fetched < 300);

    // Best-effort cleanup of picker session
    fetch(`https://photospicker.googleapis.com/v1/sessions/${encodeURIComponent(params.sessionId)}`, {
      method: 'DELETE',
      headers,
    }).catch(() => {});

    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_photos',
      fetched,
      dates,
      syncType: 'picker',
      message: `Imported ${fetched} selected photo(s) from Google Photos Picker.`,
    });
    return { service: 'photos', fetched, dates };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Photos Picker ingestion failed.';
    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_photos',
      fetched,
      dates,
      syncType: 'picker',
      message: `Photos Picker stopped at ${fetched} item(s).`,
      errorMessage: msg,
    });
    throw err;
  }
}

export async function importGooglePhotosTakeout(params: {
  userId: number;
  year: number;
  fileName: string;
  buffer: Buffer;
}) {
  if (params.buffer.length === 0) throw new Error('Uploaded file is empty.');
  if (params.buffer.length > MAX_TAKEOUT_BYTES) {
    throw new Error('Takeout archive exceeds the 25 MB safety limit.');
  }

  const safeName = params.fileName.replace(/[^a-zA-Z0-9._\- ()]/g, '_').slice(0, 120) || 'photos_takeout';
  const ext = safeName.slice(safeName.lastIndexOf('.') + 1).toLowerCase();
  if (ext !== 'zip' && ext !== 'json') {
    throw new Error('Upload a Google Takeout Photos ZIP archive or metadata JSON file.');
  }

  const hash = sha256Hex(params.buffer);
  const [fileRow] = await db
    .insert(importedFiles)
    .values({
      userId: params.userId,
      fileName: safeName,
      mimeType: ext === 'zip' ? 'application/zip' : 'application/json',
      fileSizeBytes: params.buffer.length,
      sha256Hash: hash,
      category: 'personal',
      lane: 'Life',
      sourcePlatform: 'google_photos',
      privacyClassification: 'private',
      status: 'processing',
    })
    .returning({ id: importedFiles.id });

  const dates: string[] = [];
  let fetched = 0;

  const ingestJsonPayload = async (entryName: string, rawJson: string) => {
    const parsed = JSON.parse(rawJson.replace(/^\uFEFF/, '')) as {
      title?: string;
      description?: string;
      photoTakenTime?: { timestamp?: string; formatted?: string };
      creationTime?: { timestamp?: string; formatted?: string };
      geoData?: { latitude?: number; longitude?: number };
    };
    const tsSec = Number(parsed.photoTakenTime?.timestamp || parsed.creationTime?.timestamp);
    if (!Number.isFinite(tsSec) || tsSec <= 0) return;
    const dtObj = new Date(tsSec * 1000);
    if (Number.isNaN(dtObj.getTime())) return;
    const dt = dtObj.toISOString().slice(0, 10);
    dates.push(dt);
    const title = (parsed.title || entryName.split('/').pop() || 'Photo').slice(0, 96);
    const hasGeo = Boolean(parsed.geoData?.latitude && parsed.geoData?.longitude);
    const recId = sha256Hex(`takeout:${entryName}:${tsSec}`).slice(0, 40);
    const eventUid = sha256Hex(`${params.userId}:google_photos:${recId}`).slice(0, 32);

    await db
      .insert(normalizedEvents)
      .values({
        eventUid,
        userId: params.userId,
        mode: 'individual',
        sourcePlatform: 'google_photos',
        sourceRecordId: recId,
        originType: 'imported',
        eventType: 'photo_memory',
        category: 'Life',
        eventDate: dt,
        eventTimestamp: dtObj.toISOString(),
        title: `Photo: ${title}`.slice(0, 96),
        description: parsed.description?.slice(0, 400) || `Google Photos Takeout metadata from ${dt}${hasGeo ? ' (includes GPS location)' : ''}.`,
        metadata: { fileId: fileRow.id, sourceFilename: entryName, hasGeo },
        evidenceRef: `Takeout · ${entryName}`,
        evidenceQuote: `${dt} | ${title}`.slice(0, 260),
        confidence: 'verified',
        impact: 1,
        privacyClassification: 'private',
        verificationStatus: 'verified',
      })
      .onConflictDoNothing();
    fetched++;
  };

  try {
    if (ext === 'json') {
      await ingestJsonPayload(safeName, params.buffer.toString('utf8'));
    } else {
      const isZip =
        params.buffer.length >= 4 &&
        params.buffer[0] === 0x50 &&
        params.buffer[1] === 0x4b;
      if (!isZip) throw new Error('File does not have a valid ZIP archive header.');
      const zip = await JSZip.loadAsync(params.buffer);
      const entries = Object.values(zip.files).filter((e) => !e.dir);
      if (entries.length > MAX_TAKEOUT_ENTRIES) {
        throw new Error(`Archive has ${entries.length} entries, exceeding the ${MAX_TAKEOUT_ENTRIES}-entry safety limit.`);
      }
      let total = 0;
      for (const entry of entries) {
        if (fetched >= 300) break;
        const clean = sanitizeZipPath(entry.name);
        if (!clean || !clean.toLowerCase().endsWith('.json')) continue;
        const buf = await entry.async('nodebuffer');
        if (buf.length > MAX_ENTRY_BYTES) continue;
        const compressed = (entry as unknown as { _data?: { compressedSize?: number } })._data?.compressedSize ?? 0;
        if (compressed > 0 && buf.length / compressed > MAX_RATIO) {
          throw new Error(`Entry "${clean}" triggered compression ratio protection.`);
        }
        total += buf.length;
        if (total > MAX_TOTAL_BYTES) {
          throw new Error('Archive uncompressed payload exceeds safety limit.');
        }
        try {
          await ingestJsonPayload(clean, buf.toString('utf8'));
        } catch {
          // skip unreadable json sidecars
        }
      }
    }

    const sorted = [...dates].sort();
    await db
      .update(importedFiles)
      .set({
        status: fetched > 0 ? 'completed' : 'failed',
        recordCount: fetched,
        dateRangeStart: sorted[0] ?? null,
        dateRangeEnd: sorted[sorted.length - 1] ?? null,
        errorMessage: fetched === 0 ? 'No Google Photos metadata JSON sidecars found in archive.' : null,
      })
      .where(and(eq(importedFiles.id, fileRow.id), eq(importedFiles.userId, params.userId)));

    const conn = await upsertGoogleConnection({
      userId: params.userId,
      platform: 'google_photos',
      accountName: 'Google Photos (Takeout)',
    });
    await finalizeGoogleSync({
      userId: params.userId,
      connId: conn.id,
      platform: 'google_photos',
      fetched,
      dates,
      syncType: 'takeout',
      message: `Imported ${fetched} photo metadata record(s) from ${safeName}.`,
      errorMessage: fetched === 0 ? 'No photo metadata JSON files found.' : undefined,
    });

    return { fileId: fileRow.id, fileName: safeName, fetched, dateRangeStart: sorted[0] ?? null, dateRangeEnd: sorted[sorted.length - 1] ?? null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Photos Takeout import failed.';
    await db
      .update(importedFiles)
      .set({ status: 'failed', errorMessage: msg })
      .where(and(eq(importedFiles.id, fileRow.id), eq(importedFiles.userId, params.userId)));
    throw err;
  }
}

export async function getGoogleSuiteStatus(userId: number, year: number) {
  const [conns, events, logs] = await Promise.all([
    db.select().from(socialConnections).where(eq(socialConnections.userId, userId)),
    db.select().from(normalizedEvents).where(eq(normalizedEvents.userId, userId)),
    db
      .select()
      .from(socialSyncLogs)
      .where(eq(socialSyncLogs.userId, userId))
      .orderBy(desc(socialSyncLogs.startedAt))
      .limit(25),
  ]);

  const yearPrefix = `${year}-`;
  const services = GOOGLE_SERVICE_CATALOG.map((meta) => {
    const conn = conns.find((c) => c.platform === meta.platform);
    const svcEvents = events.filter((e) => e.sourcePlatform === meta.platform && e.eventDate.startsWith(yearPrefix));
    const allDates = svcEvents.map((e) => e.eventDate).sort();
    const svcLogs = logs.filter((l) => l.platform === meta.platform).slice(0, 3);
    const status =
      conn?.status === 'disconnected' && svcEvents.length === 0
        ? 'disconnected'
        : conn?.status || (svcEvents.length > 0 ? 'connected' : 'not_connected');

    return {
      ...meta,
      connectionId: conn?.id ?? null,
      status,
      accountName: conn?.accountName ?? null,
      yearRecords: svcEvents.length,
      dateRangeStart: allDates[0] ?? conn?.coverageStart ?? null,
      dateRangeEnd: allDates[allDates.length - 1] ?? conn?.coverageEnd ?? null,
      lastSyncAt: conn?.lastSyncAt?.toISOString() ?? null,
      lastError: conn?.lastError ?? null,
      recentLogs: svcLogs.map((l) => ({
        status: l.status,
        message: l.message,
        recordsFetched: l.recordsFetched,
        startedAt: l.startedAt.toISOString(),
      })),
    };
  });

  return {
    year,
    services,
    connectedCount: services.filter((s) => s.status === 'connected' || s.status === 'partially_available' || s.yearRecords > 0).length,
    totalRecords: services.reduce((sum, s) => sum + s.yearRecords, 0),
  };
}

export async function disconnectGoogleService(userId: number, service: GoogleServiceKey, removeRecords = false) {
  const platform = GOOGLE_SERVICE_PLATFORM[service];
  await db
    .update(socialConnections)
    .set({ status: 'disconnected', lastError: null, updatedAt: new Date() })
    .where(and(eq(socialConnections.userId, userId), eq(socialConnections.platform, platform)));

  if (removeRecords) {
    await db
      .delete(normalizedEvents)
      .where(and(eq(normalizedEvents.userId, userId), eq(normalizedEvents.sourcePlatform, platform)));
  }
}
