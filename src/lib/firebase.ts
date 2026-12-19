import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export type GoogleServiceKey = 'drive' | 'tasks' | 'calendar' | 'photos' | 'gmail';

export const GOOGLE_SERVICE_SCOPES: Record<GoogleServiceKey, string> = {
  drive: 'https://www.googleapis.com/auth/drive.readonly',
  tasks: 'https://www.googleapis.com/auth/tasks.readonly',
  calendar: 'https://www.googleapis.com/auth/calendar.readonly',
  photos: 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
  gmail: 'https://www.googleapis.com/auth/gmail.readonly',
};

export const WORKSPACE_SCOPES = [
  GOOGLE_SERVICE_SCOPES.gmail,
  GOOGLE_SERVICE_SCOPES.calendar,
  GOOGLE_SERVICE_SCOPES.drive,
  GOOGLE_SERVICE_SCOPES.tasks,
  GOOGLE_SERVICE_SCOPES.photos,
];

// Strictly in-memory cache for Google OAuth access tokens (never localStorage/sessionStorage/DB)
const serviceTokenCache = new Map<GoogleServiceKey, string>();
let lastAuthenticatedUid: string | null = null;
let cachedWorkspaceToken: string | null = null;

export function getCachedServiceToken(service: GoogleServiceKey): string | null {
  return serviceTokenCache.get(service) ?? null;
}

export function clearCachedServiceToken(service: GoogleServiceKey): void {
  serviceTokenCache.delete(service);
}

export function clearAllServiceTokens(): void {
  serviceTokenCache.clear();
  cachedWorkspaceToken = null;
}

export function getCachedWorkspaceToken(): string | null {
  return cachedWorkspaceToken;
}

export function clearCachedWorkspaceToken(): void {
  clearAllServiceTokens();
}

export function subscribeToAuth(
  callback: (user: User | null, workspaceToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      lastAuthenticatedUid = null;
      clearAllServiceTokens();
      callback(null, null);
    } else {
      // If a different Google user signed in on the same browser, wipe previous user's tokens immediately
      if (lastAuthenticatedUid && lastAuthenticatedUid !== user.uid) {
        clearAllServiceTokens();
      }
      lastAuthenticatedUid = user.uid;
      callback(user, cachedWorkspaceToken);
    }
  });
}

/**
 * Multi-user base identity sign-in (openid, email, profile only).
 * Always shows account selector so any number of users can sign in or switch accounts freely.
 */
export async function signInWithGoogleIdentity(): Promise<User> {
  const identityProvider = new GoogleAuthProvider();
  identityProvider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, identityProvider);
  if (lastAuthenticatedUid && lastAuthenticatedUid !== result.user.uid) {
    clearAllServiceTokens();
  }
  lastAuthenticatedUid = result.user.uid;
  return result.user;
}

/**
 * Incremental per-service read-only authorization.
 * Requests ONLY the selected service scope and caches the access token strictly in memory.
 */
export async function authorizeGoogleService(service: GoogleServiceKey): Promise<{
  user: User;
  accessToken: string;
}> {
  const svcProvider = new GoogleAuthProvider();
  svcProvider.addScope(GOOGLE_SERVICE_SCOPES[service]);

  const params: Record<string, string> = {
    include_granted_scopes: 'true',
  };
  if (auth.currentUser?.email) {
    params.login_hint = auth.currentUser.email;
  } else {
    params.prompt = 'select_account';
  }
  svcProvider.setCustomParameters(params);

  const result = await signInWithPopup(auth, svcProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken?.trim();
  if (!accessToken) {
    throw new Error(`Google did not return an access token for ${service}. Please try again and allow read-only access.`);
  }

  if (lastAuthenticatedUid && lastAuthenticatedUid !== result.user.uid) {
    clearAllServiceTokens();
  }
  lastAuthenticatedUid = result.user.uid;
  serviceTokenCache.set(service, accessToken);
  return { user: result.user, accessToken };
}

/**
 * Legacy helper kept for compatibility — delegates to multi-scope prompt only when called explicitly.
 */
export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  workspaceToken: string | null;
}> {
  const wsProvider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    wsProvider.addScope(scope);
  }
  wsProvider.setCustomParameters({ prompt: 'select_account', include_granted_scopes: 'true' });
  const result = await signInWithPopup(auth, wsProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedWorkspaceToken = credential.accessToken;
    for (const key of Object.keys(GOOGLE_SERVICE_SCOPES) as GoogleServiceKey[]) {
      serviceTokenCache.set(key, credential.accessToken);
    }
  }
  lastAuthenticatedUid = result.user.uid;
  return { user: result.user, workspaceToken: cachedWorkspaceToken };
}

export async function signOutUser(): Promise<void> {
  clearAllServiceTokens();
  lastAuthenticatedUid = null;
  await signOut(auth);
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const idToken = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${idToken}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
