/**
 * Automation job logs and in-app notifications for Firestore.
 *
 * Both are stored as arrays inside a single meta document per user
 * (capped at 100 items for logs, 200 for notifications).
 */

import { users } from './shared';

// ── Types ─────────────────────────────────────────────────────────────────────

export type AutomationJobLogRecord = {
  jobName: string;
  startedAt: string;
  finishedAt: string;
  status: 'success' | 'skipped' | 'failed';
  itemsProcessed: number;
  errorsCount: number;
  summary: string;
  details?: Record<string, unknown>;
};

export type AutomationNotificationRecord = {
  id: string;
  type: string;
  title: string;
  body: string;
  channel: 'in_app' | 'email' | 'both';
  metadata?: Record<string, unknown>;
  createdAt: string;
  readAt?: string | null;
};

// ── Job logs ──────────────────────────────────────────────────────────────────

export async function appendAutomationJobLogFirebase(userId: string, data: AutomationJobLogRecord) {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  const ref = u.collection('meta').doc('automationLogs');
  const existing = await ref.get();
  const current = existing.exists && Array.isArray(existing.data()?.items)
    ? (existing.data()?.items as AutomationJobLogRecord[])
    : [];
  const next = [data, ...current].slice(0, 100);
  await ref.set({ userId, items: next, updatedAt: new Date() }, { merge: true });
}

export async function listAutomationJobLogsFirebase(userId: string, limit = 20): Promise<AutomationJobLogRecord[]> {
  const u = users(userId);
  if (!u) return [];
  const snap = await u.collection('meta').doc('automationLogs').get();
  if (!snap.exists) return [];
  const items = snap.data()?.items;
  if (!Array.isArray(items)) return [];
  return items.slice(0, Math.max(1, Math.min(limit, 100)));
}

// ── Notifications ─────────────────────────────────────────────────────────────

export async function appendAutomationNotificationFirebase(
  userId: string,
  data: Omit<AutomationNotificationRecord, 'id' | 'createdAt'>,
): Promise<AutomationNotificationRecord> {
  const u = users(userId);
  if (!u) throw new Error('Firebase Firestore is not configured');
  const ref = u.collection('meta').doc('automationNotifications');
  const existing = await ref.get();
  const current = existing.exists && Array.isArray(existing.data()?.items)
    ? (existing.data()?.items as AutomationNotificationRecord[])
    : [];

  const record: AutomationNotificationRecord = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    type: data.type,
    title: data.title,
    body: data.body,
    channel: data.channel,
    metadata: data.metadata,
    createdAt: new Date().toISOString(),
    readAt: null,
  };

  const next = [record, ...current].slice(0, 200);
  await ref.set({ userId, items: next, updatedAt: new Date() }, { merge: true });
  return record;
}

export async function listAutomationNotificationsFirebase(userId: string, limit = 50): Promise<AutomationNotificationRecord[]> {
  const u = users(userId);
  if (!u) return [];
  const snap = await u.collection('meta').doc('automationNotifications').get();
  if (!snap.exists) return [];
  const items = snap.data()?.items;
  if (!Array.isArray(items)) return [];
  return items.slice(0, Math.max(1, Math.min(limit, 200)));
}
