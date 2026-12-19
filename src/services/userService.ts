import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { setRlsUserId } from '../db/rlsContext.ts';
import { auditLogs, users } from '../db/schema.ts';

export const CURRENT_PRIVACY_POLICY_VERSION = '2026-12-19';

export interface DbUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  activeMode: string;
  activeYear: number;
  ownerLabel: string | null;
  registrationStatus: string;
  registeredAt: Date | null;
  termsAcceptedAt: Date | null;
  privacyPolicyVersion: string | null;
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
}): Promise<DbUserRecord> {
  try {
    const result = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? null,
        photoUrl: params.photoUrl ?? null,
        registrationStatus: 'pending_consent',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          ...(params.displayName ? { displayName: params.displayName } : {}),
          ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    const userRecord = result[0];
    if (userRecord) {
      setRlsUserId(userRecord.id);
    }
    return userRecord;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Unable to sync user profile. Please try again.', { cause: error });
  }
}

export async function completeUserRegistration(params: {
  userId: number;
  displayName?: string;
  ownerLabel?: string;
  policyVersion?: string;
}): Promise<DbUserRecord> {
  const now = new Date();
  const [updated] = await db
    .update(users)
    .set({
      ...(params.displayName ? { displayName: params.displayName.slice(0, 80) } : {}),
      ...(params.ownerLabel ? { ownerLabel: params.ownerLabel.slice(0, 80) } : {}),
      registrationStatus: 'active',
      registeredAt: now,
      termsAcceptedAt: now,
      privacyPolicyVersion: params.policyVersion || CURRENT_PRIVACY_POLICY_VERSION,
      updatedAt: now,
    })
    .where(eq(users.id, params.userId))
    .returning();
  return updated;
}

export async function updateUserPreferences(
  userId: number,
  prefs: { activeMode?: 'individual' | 'team'; activeYear?: number; ownerLabel?: string }
): Promise<DbUserRecord | null> {
  try {
    const updated = await db
      .update(users)
      .set({
        ...(prefs.activeMode ? { activeMode: prefs.activeMode } : {}),
        ...(typeof prefs.activeYear === 'number' ? { activeYear: prefs.activeYear } : {}),
        ...(typeof prefs.ownerLabel === 'string' ? { ownerLabel: prefs.ownerLabel } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated[0] ?? null;
  } catch (error) {
    console.error('Failed to update user preferences:', error);
    throw new Error('Unable to update preferences.', { cause: error });
  }
}

export async function writeAuditLog(params: {
  userId: number;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId: params.userId,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? null,
      details: params.details ?? {},
    });
  } catch (error) {
    console.error('Audit log write failed:', error);
  }
}
