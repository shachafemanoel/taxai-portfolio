/**
 * Per-user automation preferences, stored at users/{uid}/meta/automationPreferences.
 * Missing doc ⇒ DEFAULT_AUTOMATION_PREFERENCES.
 */

import { users } from '@/lib/firebase/shared';
import {
  AutomationPreferences,
  DEFAULT_AUTOMATION_PREFERENCES,
} from './types';

function prefsRef(userId: string) {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  return u.collection('meta').doc('automationPreferences');
}

function mergeWithDefaults(raw: Record<string, unknown> | undefined): AutomationPreferences {
  return {
    ...DEFAULT_AUTOMATION_PREFERENCES,
    ...(raw ?? {}),
  } as AutomationPreferences;
}

export async function getAutomationPreferences(userId: string): Promise<AutomationPreferences> {
  const snap = await prefsRef(userId).get();
  if (!snap.exists) return { ...DEFAULT_AUTOMATION_PREFERENCES };
  return mergeWithDefaults(snap.data() as Record<string, unknown>);
}

export async function updateAutomationPreferences(
  userId: string,
  patch: Partial<AutomationPreferences>,
): Promise<AutomationPreferences> {
  const ref = prefsRef(userId);
  const next = {
    ...patch,
    updated_at: new Date().toISOString(),
  };
  await ref.set(next, { merge: true });
  const snap = await ref.get();
  return mergeWithDefaults(snap.data() as Record<string, unknown>);
}

/** Server-managed watermark update; advanced only after a successful import. */
export async function updateWatermark(
  userId: string,
  watermark: { history_id?: string | null; internal_date?: number | null },
): Promise<void> {
  const patch: Partial<AutomationPreferences> = { updated_at: new Date().toISOString() };
  if (watermark.history_id !== undefined) patch.gmail_last_history_id = watermark.history_id;
  if (watermark.internal_date !== undefined) {
    patch.gmail_last_scanned_internal_date = watermark.internal_date;
  }
  await prefsRef(userId).set(patch, { merge: true });
}
