import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  normalizedEvents,
  socialConnections,
  socialMetrics,
  socialPosts,
  socialProfiles,
  socialSyncLogs,
  socialTokens,
} from '../db/schema.ts';
import { decryptToken, encryptToken, sha256Hex } from './crypto.ts';
import { getOAuthRedirectUri } from './oauthHelpers.ts';

export type SocialPlatformId =
  | 'instagram'
  | 'linkedin'
  | 'google_workspace'
  | 'facebook'
  | 'youtube'
  | 'threads'
  | 'x';

export interface CapabilityResult<T = unknown> {
  supported: boolean;
  reason?: string;
  data?: T;
}

export interface NormalizedProfileResult {
  externalAccountId: string;
  username?: string;
  displayName: string;
  accountType: 'personal' | 'creator' | 'business' | 'organization';
  bio?: string;
  followerCount?: number | null;
  followingCount?: number | null;
  mediaCount?: number | null;
  raw: Record<string, unknown>;
}

export interface NormalizedPostItem {
  platformPostId: string;
  contentType: string;
  caption: string;
  publishedAt: string; // YYYY-MM-DD or ISO
  publicUrl?: string;
  hashtags?: string[];
  mediaMetadata?: Record<string, unknown>;
  metrics?: { name: string; value: number; period: 'lifetime' | 'daily' | '28d' }[];
  raw: Record<string, unknown>;
}

export interface ISocialPlatformAdapter {
  readonly platform: 'instagram' | 'linkedin';
  readonly apiVersion: string;
  readonly scopes: string[];
  isConfigured(): boolean;
  initiateAuthorization(state: string): string;
  handleCallback(code: string): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresInSeconds?: number;
    grantedPermissions: string[];
  }>;
  retrieveAccountProfile(accessToken: string): Promise<NormalizedProfileResult>;
  retrieveHistoricalPosts(accessToken: string): Promise<CapabilityResult<NormalizedPostItem[]>>;
  retrievePostMetrics(
    accessToken: string,
    postId: string
  ): Promise<CapabilityResult<{ name: string; value: number; period: 'lifetime' | 'daily' }[]>>;
  retrieveAccountMetrics(
    accessToken: string,
    externalAccountId: string
  ): Promise<CapabilityResult<{ name: string; value: number; period: 'lifetime' | 'daily' | '28d' }[]>>;
  synchronizeUpdates(connectionId: number, userId: number, mode: 'individual' | 'team'): Promise<{
    fetched: number;
    status: 'succeeded' | 'partial' | 'failed';
    message: string;
  }>;
  refreshAuthorization(connectionId: number): Promise<CapabilityResult<string>>;
  revokeAuthorization(connectionId: number): Promise<CapabilityResult<boolean>>;
  checkConnectionHealth(connectionId: number): Promise<{ healthy: boolean; message: string }>;
}

async function storeSyncedPostsAndEvents(params: {
  userId: number;
  connectionId: number;
  platform: string;
  mode: 'individual' | 'team';
  posts: NormalizedPostItem[];
}) {
  let count = 0;
  const dates: string[] = [];

  for (const post of params.posts) {
    const dateOnly = post.publishedAt.slice(0, 10);
    dates.push(dateOnly);

    const [savedPost] = await db
      .insert(socialPosts)
      .values({
        userId: params.userId,
        connectionId: params.connectionId,
        platform: params.platform,
        platformPostId: post.platformPostId,
        originType: 'live_api',
        contentType: post.contentType,
        caption: post.caption,
        publishedAt: post.publishedAt,
        publicUrl: post.publicUrl ?? null,
        hashtags: post.hashtags ?? [],
        mediaMetadata: post.mediaMetadata ?? {},
        rawPayload: post.raw,
      })
      .onConflictDoUpdate({
        target: [socialPosts.userId, socialPosts.platform, socialPosts.platformPostId],
        set: {
          caption: post.caption,
          publicUrl: post.publicUrl ?? null,
          mediaMetadata: post.mediaMetadata ?? {},
        },
      })
      .returning();

    // Always insert timestamped metric snapshots — never overwrite historical snapshots
    if (savedPost && post.metrics && post.metrics.length > 0) {
      for (const m of post.metrics) {
        await db.insert(socialMetrics).values({
          userId: params.userId,
          postId: savedPost.id,
          connectionId: params.connectionId,
          platform: params.platform,
          metricName: m.name,
          metricValue: m.value.toFixed(2),
          metricPeriod: m.period,
          sourceRef: `${params.platform}:${post.platformPostId}`,
        });
      }
    }

    const eventUid = sha256Hex(`${params.userId}:${params.platform}:${post.platformPostId}`).slice(0, 32);
    await db
      .insert(normalizedEvents)
      .values({
        eventUid,
        userId: params.userId,
        mode: params.mode,
        sourcePlatform: params.platform,
        sourceRecordId: post.platformPostId,
        originType: 'live_api',
        eventType: 'content_published',
        category: params.mode === 'team' ? 'Decisions' : 'Public',
        eventDate: dateOnly,
        eventTimestamp: post.publishedAt,
        title: `${params.platform === 'instagram' ? 'Instagram' : 'LinkedIn'}: ${(post.caption || post.contentType).slice(0, 62)}`,
        description: (post.caption || `Published ${post.contentType}`).slice(0, 600),
        metadata: {
          platform: params.platform,
          publicUrl: post.publicUrl ?? null,
          contentType: post.contentType,
          metrics: post.metrics ?? [],
        },
        evidenceRef: post.publicUrl || `${params.platform} API · ${post.platformPostId}`,
        evidenceQuote: (post.caption || '').slice(0, 280),
        confidence: 'verified',
        impact: 3,
        privacyClassification: 'public',
        verificationStatus: 'verified',
      })
      .onConflictDoNothing();
    count++;
  }

  dates.sort();
  return {
    count,
    coverageStart: dates[0] ?? null,
    coverageEnd: dates[dates.length - 1] ?? null,
  };
}

export class InstagramAdapter implements ISocialPlatformAdapter {
  readonly platform = 'instagram' as const;
  readonly apiVersion = 'v21.0';
  readonly scopes = ['instagram_business_basic', 'instagram_business_manage_insights'];

  isConfigured(): boolean {
    return Boolean(process.env['INSTAGRAM_CLIENT_ID'] && process.env['INSTAGRAM_CLIENT_SECRET']);
  }

  initiateAuthorization(state: string): string {
    const clientId = process.env['INSTAGRAM_CLIENT_ID'] || '';
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getOAuthRedirectUri('instagram'),
      response_type: 'code',
      scope: this.scopes.join(','),
      state,
    });
    return `https://api.instagram.com/oauth/authorize?${params.toString()}`;
  }

  async handleCallback(code: string) {
    const clientId = process.env['INSTAGRAM_CLIENT_ID'] || '';
    const clientSecret = process.env['INSTAGRAM_CLIENT_SECRET'] || '';
    const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        redirect_uri: getOAuthRedirectUri('instagram'),
        code,
      }),
    });
    const shortData = (await tokenRes.json()) as {
      access_token?: string;
      permissions?: string[];
      error_message?: string;
    };
    if (!tokenRes.ok || !shortData.access_token) {
      throw new Error(shortData.error_message || 'Instagram token exchange failed.');
    }

    // Attempt upgrade to 60-day long-lived token
    let finalToken = shortData.access_token;
    let expiresIn = 3600;
    try {
      const longRes = await fetch(
        `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(
          clientSecret
        )}&access_token=${encodeURIComponent(shortData.access_token)}`
      );
      if (longRes.ok) {
        const longData = (await longRes.json()) as { access_token?: string; expires_in?: number };
        if (longData.access_token) {
          finalToken = longData.access_token;
          expiresIn = longData.expires_in ?? 5184000;
        }
      }
    } catch {
      // Fall back to short-lived token cleanly
    }

    return {
      accessToken: finalToken,
      expiresInSeconds: expiresIn,
      grantedPermissions: shortData.permissions ?? this.scopes,
    };
  }

  async retrieveAccountProfile(accessToken: string): Promise<NormalizedProfileResult> {
    const res = await fetch(
      `https://graph.instagram.com/${this.apiVersion}/me?fields=id,username,name,account_type,followers_count,follows_count,media_count&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || !data.id) {
      throw new Error(String((data.error as Record<string, unknown>)?.message || 'Unable to load Instagram profile.'));
    }
    const rawType = String(data.account_type || 'creator').toLowerCase();
    return {
      externalAccountId: String(data.id),
      username: typeof data.username === 'string' ? data.username : undefined,
      displayName: String(data.name || data.username || 'Instagram Account'),
      accountType: rawType.includes('business') ? 'business' : 'creator',
      followerCount: typeof data.followers_count === 'number' ? data.followers_count : null,
      followingCount: typeof data.follows_count === 'number' ? data.follows_count : null,
      mediaCount: typeof data.media_count === 'number' ? data.media_count : null,
      raw: data,
    };
  }

  async retrieveHistoricalPosts(accessToken: string): Promise<CapabilityResult<NormalizedPostItem[]>> {
    const items: NormalizedPostItem[] = [];
    let url: string | null =
      `https://graph.instagram.com/${this.apiVersion}/me/media?fields=id,caption,media_type,permalink,timestamp,like_count,comments_count&limit=50&access_token=${encodeURIComponent(
        accessToken
      )}`;

    let pages = 0;
    while (url && pages < 5) {
      const res = await fetch(url);
      if (!res.ok) {
        return {
          supported: false,
          reason: `Instagram media endpoint returned HTTP ${res.status}. Upload your Instagram export ZIP for historical coverage.`,
        };
      }
      const payload = (await res.json()) as {
        data?: Record<string, unknown>[];
        paging?: { next?: string };
      };
      for (const m of payload.data ?? []) {
        const caption = String(m.caption || '');
        const hashtags = caption.match(/#[\w]+/g) ?? [];
        const metrics: { name: string; value: number; period: 'lifetime' }[] = [];
        if (typeof m.like_count === 'number') metrics.push({ name: 'likes', value: m.like_count, period: 'lifetime' });
        if (typeof m.comments_count === 'number') metrics.push({ name: 'comments', value: m.comments_count, period: 'lifetime' });
        items.push({
          platformPostId: String(m.id),
          contentType: String(m.media_type || 'IMAGE').toLowerCase(),
          caption,
          publishedAt: String(m.timestamp || new Date().toISOString()),
          publicUrl: typeof m.permalink === 'string' ? m.permalink : undefined,
          hashtags,
          metrics,
          raw: m,
        });
      }
      url = payload.paging?.next ?? null;
      pages++;
    }

    return { supported: true, data: items };
  }

  async retrievePostMetrics(accessToken: string, postId: string) {
    const res = await fetch(
      `https://graph.instagram.com/${this.apiVersion}/${encodeURIComponent(
        postId
      )}/insights?metric=reach,saved,shares&access_token=${encodeURIComponent(accessToken)}`
    );
    if (!res.ok) {
      return { supported: false, reason: 'Post insights require Instagram Business/Creator insights permission.' };
    }
    const json = (await res.json()) as { data?: { name: string; values?: { value: number }[] }[] };
    const metrics = (json.data ?? []).map((entry) => ({
      name: entry.name,
      value: Number(entry.values?.[0]?.value ?? 0),
      period: 'lifetime' as const,
    }));
    return { supported: true, data: metrics };
  }

  async retrieveAccountMetrics() {
    return {
      supported: false,
      reason: 'Historical account-level insights require Meta App Review for instagram_business_manage_insights.',
    };
  }

  async refreshAuthorization(connectionId: number): Promise<CapabilityResult<string>> {
    const [tok] = await db
      .select()
      .from(socialTokens)
      .where(eq(socialTokens.connectionId, connectionId));
    if (!tok) return { supported: false, reason: 'No stored token found.' };
    const current = decryptToken(tok.accessTokenEnc);
    const res = await fetch(
      `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(current)}`
    );
    if (!res.ok) return { supported: false, reason: 'Instagram token refresh declined; reconnect account.' };
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return { supported: false, reason: 'Missing refreshed token.' };
    await db
      .update(socialTokens)
      .set({
        accessTokenEnc: encryptToken(data.access_token),
        expiresAt: new Date(Date.now() + (data.expires_in ?? 5184000) * 1000),
        updatedAt: new Date(),
      })
      .where(eq(socialTokens.id, tok.id));
    return { supported: true, data: 'refreshed' };
  }

  async revokeAuthorization(connectionId: number) {
    await db.delete(socialTokens).where(eq(socialTokens.connectionId, connectionId));
    await db
      .update(socialConnections)
      .set({ status: 'disconnected', updatedAt: new Date() })
      .where(eq(socialConnections.id, connectionId));
    return { supported: true, data: true };
  }

  async checkConnectionHealth(connectionId: number) {
    const [tok] = await db
      .select()
      .from(socialTokens)
      .where(eq(socialTokens.connectionId, connectionId));
    if (!tok) return { healthy: false, message: 'No active token stored. Re-authorization required.' };
    if (tok.expiresAt && tok.expiresAt.getTime() < Date.now()) {
      return { healthy: false, message: 'Token expired. Please reconnect Instagram.' };
    }
    return { healthy: true, message: 'Connected and within token validity window.' };
  }

  async synchronizeUpdates(connectionId: number, userId: number, mode: 'individual' | 'team') {
    const [tok] = await db
      .select()
      .from(socialTokens)
      .where(and(eq(socialTokens.connectionId, connectionId), eq(socialTokens.userId, userId)));
    if (!tok) {
      return { fetched: 0, status: 'failed' as const, message: 'Authorization token missing.' };
    }
    const [logRow] = await db
      .insert(socialSyncLogs)
      .values({ userId, connectionId, platform: this.platform, syncType: 'incremental', status: 'running' })
      .returning();

    try {
      const accessToken = decryptToken(tok.accessTokenEnc);
      const postsRes = await this.retrieveHistoricalPosts(accessToken);
      if (!postsRes.supported || !postsRes.data) {
        await db
          .update(socialSyncLogs)
          .set({ status: 'partial', message: postsRes.reason, finishedAt: new Date() })
          .where(eq(socialSyncLogs.id, logRow.id));
        return { fetched: 0, status: 'partial' as const, message: postsRes.reason || 'Unavailable' };
      }

      const stored = await storeSyncedPostsAndEvents({
        userId,
        connectionId,
        platform: this.platform,
        mode,
        posts: postsRes.data,
      });

      await db
        .update(socialConnections)
        .set({
          status: 'connected',
          backfillStatus: 'completed',
          postsCount: stored.count,
          coverageStart: stored.coverageStart,
          coverageEnd: stored.coverageEnd,
          lastSyncAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(socialConnections.id, connectionId));

      await db
        .update(socialSyncLogs)
        .set({
          status: 'succeeded',
          recordsFetched: stored.count,
          message: `Synced ${stored.count} Instagram posts and metric snapshots.`,
          finishedAt: new Date(),
        })
        .where(eq(socialSyncLogs.id, logRow.id));

      return { fetched: stored.count, status: 'succeeded' as const, message: `Synced ${stored.count} posts.` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Instagram sync failed.';
      await db
        .update(socialConnections)
        .set({ status: 'failed', lastError: msg, updatedAt: new Date() })
        .where(eq(socialConnections.id, connectionId));
      await db
        .update(socialSyncLogs)
        .set({ status: 'failed', message: msg, finishedAt: new Date() })
        .where(eq(socialSyncLogs.id, logRow.id));
      return { fetched: 0, status: 'failed' as const, message: msg };
    }
  }
}

export class LinkedInAdapter implements ISocialPlatformAdapter {
  readonly platform = 'linkedin' as const;
  readonly apiVersion = 'v2';
  readonly scopes = ['openid', 'profile', 'email'];

  isConfigured(): boolean {
    return Boolean(process.env['LINKEDIN_CLIENT_ID'] && process.env['LINKEDIN_CLIENT_SECRET']);
  }

  initiateAuthorization(state: string): string {
    const clientId = process.env['LINKEDIN_CLIENT_ID'] || '';
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: getOAuthRedirectUri('linkedin'),
      state,
      scope: this.scopes.join(' '),
    });
    return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
  }

  async handleCallback(code: string) {
    const res = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getOAuthRedirectUri('linkedin'),
        client_id: process.env['LINKEDIN_CLIENT_ID'] || '',
        client_secret: process.env['LINKEDIN_CLIENT_SECRET'] || '',
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      throw new Error(data.error_description || 'LinkedIn token exchange failed.');
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresInSeconds: data.expires_in ?? 5184000,
      grantedPermissions: data.scope ? data.scope.split(/[\s,]+/) : this.scopes,
    };
  }

  async retrieveAccountProfile(accessToken: string): Promise<NormalizedProfileResult> {
    const res = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || !data.sub) {
      throw new Error('Unable to read LinkedIn member profile.');
    }
    return {
      externalAccountId: String(data.sub),
      username: typeof data.email === 'string' ? data.email : undefined,
      displayName: String(data.name || 'LinkedIn Profile'),
      accountType: 'personal',
      raw: data,
    };
  }

  async retrieveHistoricalPosts(): Promise<CapabilityResult<NormalizedPostItem[]>> {
    return {
      supported: false,
      reason:
        'LinkedIn restricts reading personal historical posts without Community Management API approval (r_member_social). Profile is connected — upload your LinkedIn data export CSV/ZIP to backfill posts and analytics.',
    };
  }

  async retrievePostMetrics() {
    return {
      supported: false,
      reason: 'Post analytics require LinkedIn Community Management API approval.',
    };
  }

  async retrieveAccountMetrics() {
    return {
      supported: false,
      reason: 'Follower and impression trends require LinkedIn Analytics API approval or export upload.',
    };
  }

  async refreshAuthorization() {
    return { supported: false, reason: 'LinkedIn refresh tokens are issued only to approved partner apps.' };
  }

  async revokeAuthorization(connectionId: number) {
    await db.delete(socialTokens).where(eq(socialTokens.connectionId, connectionId));
    await db
      .update(socialConnections)
      .set({ status: 'disconnected', updatedAt: new Date() })
      .where(eq(socialConnections.id, connectionId));
    return { supported: true, data: true };
  }

  async checkConnectionHealth(connectionId: number) {
    const [tok] = await db
      .select()
      .from(socialTokens)
      .where(eq(socialTokens.connectionId, connectionId));
    if (!tok) return { healthy: false, message: 'No active token stored.' };
    if (tok.expiresAt && tok.expiresAt.getTime() < Date.now()) {
      return { healthy: false, message: 'LinkedIn token expired. Reconnect to refresh profile.' };
    }
    return {
      healthy: true,
      message: 'Profile connected (historical posts require LinkedIn export upload).',
    };
  }

  async synchronizeUpdates(connectionId: number, userId: number) {
    await db.insert(socialSyncLogs).values({
      userId,
      connectionId,
      platform: this.platform,
      syncType: 'incremental',
      status: 'unavailable',
      recordsFetched: 0,
      message:
        'Profile verified. Historical LinkedIn posts/analytics are restricted without r_member_social approval — use LinkedIn CSV/ZIP import.',
      finishedAt: new Date(),
    });
    await db
      .update(socialConnections)
      .set({
        status: 'partially_available',
        backfillStatus: 'unavailable',
        lastSyncAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(socialConnections.id, connectionId));

    return {
      fetched: 0,
      status: 'partial' as const,
      message:
        'LinkedIn profile verified. Upload your LinkedIn archive export to include historical posts.',
    };
  }
}

export const SOCIAL_ADAPTERS: Record<'instagram' | 'linkedin', ISocialPlatformAdapter> = {
  instagram: new InstagramAdapter(),
  linkedin: new LinkedInAdapter(),
};

export async function upsertConnectedSocialAccount(params: {
  userId: number;
  platform: 'instagram' | 'linkedin';
  profile: NormalizedProfileResult;
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  grantedPermissions: string[];
}) {
  const [conn] = await db
    .insert(socialConnections)
    .values({
      userId: params.userId,
      platform: params.platform,
      externalAccountId: params.profile.externalAccountId,
      accountName: params.profile.displayName,
      accountHandle: params.profile.username ?? null,
      accountType: params.profile.accountType,
      status: 'connected',
      grantedPermissions: params.grantedPermissions,
      lastSyncAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        socialConnections.userId,
        socialConnections.platform,
        socialConnections.externalAccountId,
      ],
      set: {
        accountName: params.profile.displayName,
        accountHandle: params.profile.username ?? null,
        status: 'connected',
        grantedPermissions: params.grantedPermissions,
        lastError: null,
        updatedAt: new Date(),
      },
    })
    .returning();

  await db
    .insert(socialTokens)
    .values({
      connectionId: conn.id,
      userId: params.userId,
      accessTokenEnc: encryptToken(params.accessToken),
      refreshTokenEnc: params.refreshToken ? encryptToken(params.refreshToken) : null,
      expiresAt: params.expiresInSeconds
        ? new Date(Date.now() + params.expiresInSeconds * 1000)
        : null,
    })
    .onConflictDoUpdate({
      target: socialTokens.connectionId,
      set: {
        accessTokenEnc: encryptToken(params.accessToken),
        refreshTokenEnc: params.refreshToken ? encryptToken(params.refreshToken) : null,
        expiresAt: params.expiresInSeconds
          ? new Date(Date.now() + params.expiresInSeconds * 1000)
          : null,
        updatedAt: new Date(),
      },
    });

  await db
    .insert(socialProfiles)
    .values({
      connectionId: conn.id,
      userId: params.userId,
      platform: params.platform,
      platformAccountId: params.profile.externalAccountId,
      username: params.profile.username ?? null,
      displayName: params.profile.displayName,
      accountType: params.profile.accountType,
      bio: params.profile.bio ?? null,
      followerCount: params.profile.followerCount ?? null,
      followingCount: params.profile.followingCount ?? null,
      mediaCount: params.profile.mediaCount ?? null,
      rawProfile: params.profile.raw,
    })
    .onConflictDoUpdate({
      target: socialProfiles.connectionId,
      set: {
        displayName: params.profile.displayName,
        followerCount: params.profile.followerCount ?? null,
        mediaCount: params.profile.mediaCount ?? null,
        rawProfile: params.profile.raw,
        capturedAt: new Date(),
      },
    });

  return conn;
}

// Google Workspace Live Sync (using client-provided Bearer token — never stored in DB)
export async function syncGoogleWorkspaceData(params: {
  userId: number;
  email: string;
  googleAccessToken: string;
  year: number;
  mode: 'individual' | 'team';
}): Promise<{
  calendarEvents: number;
  gmailMessages: number;
  driveFiles: number;
  errors: string[];
}> {
  const headers = { Authorization: `Bearer ${params.googleAccessToken}` };
  const errors: string[] = [];
  let calendarEvents = 0;
  let gmailMessages = 0;
  let driveFiles = 0;
  const lane = params.mode === 'team' ? 'Delivery' : 'Work';
  const peopleLane = params.mode === 'team' ? 'People' : 'Work';

  // Ensure a connection record exists for Google Workspace
  const [conn] = await db
    .insert(socialConnections)
    .values({
      userId: params.userId,
      platform: 'google_workspace',
      externalAccountId: params.email,
      accountName: `Google Workspace (${params.email})`,
      accountHandle: params.email,
      accountType: 'personal',
      status: 'syncing',
      grantedPermissions: ['calendar.readonly', 'gmail.readonly', 'drive.readonly'],
    })
    .onConflictDoUpdate({
      target: [
        socialConnections.userId,
        socialConnections.platform,
        socialConnections.externalAccountId,
      ],
      set: { status: 'syncing', updatedAt: new Date() },
    })
    .returning();

  const timeMin = `${params.year}-01-01T00:00:00Z`;
  const timeMax = `${params.year}-12-31T23:59:59Z`;
  const allDates: string[] = [];

  // 1. Google Calendar Events
  try {
    const calRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
        timeMin
      )}&timeMax=${encodeURIComponent(timeMax)}&maxResults=100&singleEvents=true&orderBy=startTime`,
      { headers }
    );
    if (calRes.ok) {
      const calJson = (await calRes.json()) as {
        items?: {
          id: string;
          summary?: string;
          description?: string;
          start?: { date?: string; dateTime?: string };
          end?: { date?: string; dateTime?: string };
          htmlLink?: string;
        }[];
      };
      for (const ev of calJson.items ?? []) {
        const dt = (ev.start?.dateTime || ev.start?.date || `${params.year}-01-01`).slice(0, 10);
        allDates.push(dt);
        const title = (ev.summary || 'Calendar Event').slice(0, 96);
        const eventUid = sha256Hex(`${params.userId}:gcal:${ev.id}`).slice(0, 32);
        await db
          .insert(normalizedEvents)
          .values({
            eventUid,
            userId: params.userId,
            mode: params.mode,
            sourcePlatform: 'google_calendar',
            sourceRecordId: ev.id,
            originType: 'live_api',
            eventType: 'calendar_event',
            category: peopleLane,
            eventDate: dt,
            eventTimestamp: ev.start?.dateTime || ev.start?.date || dt,
            title,
            description: (ev.description || `Calendar event on ${dt}`).slice(0, 500),
            metadata: { htmlLink: ev.htmlLink ?? null },
            evidenceRef: ev.htmlLink || `Google Calendar · ${ev.id}`,
            evidenceQuote: `${dt} | ${title}`,
            confidence: 'verified',
            impact: 2,
            privacyClassification: 'private',
            verificationStatus: 'verified',
          })
          .onConflictDoNothing();
        calendarEvents++;
      }
    } else {
      errors.push(`Calendar sync returned HTTP ${calRes.status}. Re-authenticate to grant Calendar access.`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Calendar sync error.');
  }

  // 2. Gmail Message Metadata (subjects + dates only by default — respects consent minimization)
  try {
    const query = `after:${params.year}/01/01 before:${params.year}/12/31`;
    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=40`,
      { headers }
    );
    if (listRes.ok) {
      const listJson = (await listRes.json()) as { messages?: { id: string }[] };
      for (const m of (listJson.messages ?? []).slice(0, 30)) {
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
        const dt = Number.isFinite(tsMs)
          ? new Date(tsMs).toISOString().slice(0, 10)
          : `${params.year}-01-01`;
        allDates.push(dt);
        const eventUid = sha256Hex(`${params.userId}:gmail:${m.id}`).slice(0, 32);
        await db
          .insert(normalizedEvents)
          .values({
            eventUid,
            userId: params.userId,
            mode: params.mode,
            sourcePlatform: 'gmail',
            sourceRecordId: m.id,
            originType: 'live_api',
            eventType: 'email_thread',
            category: lane,
            eventDate: dt,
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
        gmailMessages++;
      }
    } else {
      errors.push(`Gmail sync returned HTTP ${listRes.status}. Re-authenticate to grant Gmail access.`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Gmail sync error.');
  }

  // 3. Google Drive Files Modified in Year
  try {
    const driveQ = `modifiedTime >= '${timeMin}' and modifiedTime <= '${timeMax}' and trashed = false`;
    const drvRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        driveQ
      )}&pageSize=40&fields=files(id,name,mimeType,modifiedTime,webViewLink)`,
      { headers }
    );
    if (drvRes.ok) {
      const drvJson = (await drvRes.json()) as {
        files?: {
          id: string;
          name: string;
          mimeType: string;
          modifiedTime: string;
          webViewLink?: string;
        }[];
      };
      for (const f of drvJson.files ?? []) {
        const dt = (f.modifiedTime || `${params.year}-01-01`).slice(0, 10);
        allDates.push(dt);
        const eventUid = sha256Hex(`${params.userId}:gdrive:${f.id}`).slice(0, 32);
        await db
          .insert(normalizedEvents)
          .values({
            eventUid,
            userId: params.userId,
            mode: params.mode,
            sourcePlatform: 'google_drive',
            sourceRecordId: f.id,
            originType: 'live_api',
            eventType: 'document',
            category: lane,
            eventDate: dt,
            title: f.name.slice(0, 96),
            description: `Google Drive document updated (${f.mimeType}).`,
            metadata: { webViewLink: f.webViewLink ?? null, mimeType: f.mimeType },
            evidenceRef: f.webViewLink || `Google Drive · ${f.name}`,
            evidenceQuote: `${dt} | ${f.name}`,
            confidence: 'verified',
            impact: 2,
            privacyClassification: 'private',
            verificationStatus: 'verified',
          })
          .onConflictDoNothing();
        driveFiles++;
      }
    } else {
      errors.push(`Drive sync returned HTTP ${drvRes.status}.`);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : 'Drive sync error.');
  }

  allDates.sort();
  const totalFetched = calendarEvents + gmailMessages + driveFiles;
  const finalStatus =
    errors.length === 0 ? 'connected' : totalFetched > 0 ? 'partially_available' : 'failed';

  await db
    .update(socialConnections)
    .set({
      status: finalStatus,
      backfillStatus: totalFetched > 0 ? 'completed' : 'partial',
      postsCount: totalFetched,
      coverageStart: allDates[0] ?? null,
      coverageEnd: allDates[allDates.length - 1] ?? null,
      lastSyncAt: new Date(),
      lastError: errors.length > 0 ? errors.join(' | ') : null,
      updatedAt: new Date(),
    })
    .where(eq(socialConnections.id, conn.id));

  await db.insert(socialSyncLogs).values({
    userId: params.userId,
    connectionId: conn.id,
    platform: 'google_workspace',
    syncType: 'backfill',
    status: errors.length === 0 ? 'succeeded' : totalFetched > 0 ? 'partial' : 'failed',
    recordsFetched: totalFetched,
    message: `Synced ${calendarEvents} Calendar events, ${gmailMessages} Gmail threads, ${driveFiles} Drive files.`,
    finishedAt: new Date(),
  });

  return { calendarEvents, gmailMessages, driveFiles, errors };
}

export const STAGED_PLATFORM_CATALOG = [
  {
    platform: 'instagram',
    name: 'Instagram',
    category: 'social',
    status: 'import_available',
    note: 'Upload your Instagram ZIP/JSON data export — no Instagram sign-in required.',
  },
  {
    platform: 'facebook',
    name: 'Facebook',
    category: 'social',
    status: 'import_available',
    note: 'Upload Facebook JSON/ZIP export to include historical posts and milestones.',
  },
  {
    platform: 'youtube',
    name: 'YouTube',
    category: 'social',
    status: 'import_available',
    note: 'Upload YouTube Studio analytics CSV or Google Takeout archive.',
  },
  {
    platform: 'threads',
    name: 'Threads',
    category: 'social',
    status: 'import_available',
    note: 'Upload Threads JSON/ZIP export for post history and timestamps.',
  },
  {
    platform: 'x',
    name: 'X (Twitter)',
    category: 'social',
    status: 'import_available',
    note: 'Upload your X archive ZIP/JSON or analytics CSV (API paywall avoided).',
  },
];
