import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

export interface PendingOAuthState {
  nonceHash: string;
  platform: 'instagram' | 'linkedin';
  firebaseUid: string;
  userId: number;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __lifemaxxingOAuthStates?: Map<string, PendingOAuthState>;
};

const pendingStates = (globalStore.__lifemaxxingOAuthStates ??= new Map());

export const OAUTH_STATE_COOKIE_NAME = 'lm_oauth_state_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

export function getOAuthRedirectUri(platform: 'instagram' | 'linkedin'): string {
  return `${getAppUrl()}/auth/callback/${platform}`;
}

export function sha256Str(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(params: {
  platform: 'instagram' | 'linkedin';
  firebaseUid: string;
  userId: number;
}): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Str(nonce),
    platform: params.platform,
    firebaseUid: params.firebaseUid,
    userId: params.userId,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedPlatform: 'instagram' | 'linkedin'
): PendingOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;
  if (entry.platform !== expectedPlatform) return null;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Str(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return valid ? entry : null;
}

export function renderOAuthCallbackHtml(params: {
  success: boolean;
  platform: string;
  errorMessage?: string;
}): string {
  const payload = params.success
    ? { type: 'OAUTH_AUTH_SUCCESS', platform: params.platform }
    : {
        type: 'OAUTH_AUTH_ERROR',
        platform: params.platform,
        error: params.errorMessage || 'Authentication failed',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = params.success
    ? `${params.platform} connected. This window will close automatically.`
    : `Unable to connect ${params.platform}. You can close this window and retry.`;

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Lifemaxxing AI OAuth</title></head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; padding: 32px; background: #faf9f6; color: #111113;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
