/**
 * Legacy name: maps OAuth subject to the Firestore user document id used for data.
 * NextAuth uses Google `sub` as `session.user.id`; we also match by email when profiles were merged.
 */

import { findUserIdByEmail, mergeUserProfile } from '@/lib/firebase/firestore-repository';

export async function resolveCanonicalUserIdForPrisma(
  oauthSub: string,
  profile: { name?: string | null; email?: string | null },
): Promise<string> {
  const byEmail = profile.email?.trim();
  if (byEmail) {
    try {
      const existing = await findUserIdByEmail(byEmail);
      if (existing) return existing;
    } catch {
      /* ignore */
    }
  }
  return oauthSub;
}

/** Ensures a user profile document exists under users/{userId}. */
export async function ensurePrismaUser(
  userId: string,
  profile?: { name?: string | null; email?: string | null },
): Promise<void> {
  try {
    await mergeUserProfile(userId, {
      name: profile?.name ?? null,
      email: profile?.email?.trim() ?? null,
    });
  } catch (err) {
    console.error('[ensurePrismaUser] mergeUserProfile failed:', err);
  }
}
