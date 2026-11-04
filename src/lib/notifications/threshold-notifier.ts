/**
 * Threshold Notifier
 *
 * Checks the Israeli Osek Patur annual revenue ceiling (₪122,833 for 2026) after
 * each Gmail income import. If the user has crossed into a warning band (70%, 85%,
 * or 95% of the ceiling), a notification document is written to Firestore under
 * `users/{userId}/notifications/{notificationId}`.
 *
 * This implements the "Osek Patur threshold monitoring" behaviour from the
 * israeli-freelancer-ops skill (Step 5).
 *
 * Bands and messages:
 *   info_70   (~₪86,000)  – Informational: you've reached 70% of the annual threshold.
 *   warning_85 (~₪104,400) – Warning: approaching threshold. Consider transition planning.
 *   urgent_95  (~₪116,700) – Urgent: very close to threshold. Conversion may be required soon.
 *   exceeded               – Exceeded: must register as Osek Murshe immediately.
 */

import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import {
  buildThresholdMonitor,
  type ThresholdBand,
  OSEK_PATUR_2026_CEILING_ILS,
} from '@/lib/freelancer-ops/rules';
import type { FreelancerBusinessType } from '@/lib/freelancer-ops/profile';

export interface ThresholdNotificationInput {
  userId: string;
  businessType: FreelancerBusinessType;
  annualRevenue: number;
  firstIncomeDate?: Date | null;
  now?: Date;
}

export interface ThresholdNotificationResult {
  notified: boolean;
  band: ThresholdBand;
  notificationId?: string;
}

/** Bands that warrant a notification. */
const NOTIFICATION_BANDS: ThresholdBand[] = ['info_70', 'warning_85', 'urgent_95', 'exceeded'];

const BAND_MESSAGES: Record<ThresholdBand, string> = {
  not_applicable: '',
  ok: '',
  info_70: `הכנסותיך הגיעו ל-70% מתקרת עוסק פטור (₪${OSEK_PATUR_2026_CEILING_ILS.toLocaleString('he-IL')} ל-2026). מומלץ להתחיל לתכנן מעבר לעוסק מורשה במידה ותמשיך לצמוח.`,
  warning_85: `הכנסותיך הגיעו ל-85% מתקרת עוסק פטור. גש/י לייעוץ עם רואה החשבון לגבי תזמון המעבר לעוסק מורשה.`,
  urgent_95: `הכנסותיך קרובות מאוד לתקרת עוסק פטור (95%+). מעבר לעוסק מורשה עשוי להידרש בקרוב. פנה/י לרשות המסים.`,
  exceeded: `חרגת מתקרת עוסק פטור (₪${OSEK_PATUR_2026_CEILING_ILS.toLocaleString('he-IL')}). עליך להירשם כעוסק מורשה מיידית ולהתחיל להוציא חשבוניות מס.`,
};

const BAND_SEVERITY: Record<ThresholdBand, 'info' | 'warning' | 'urgent' | 'critical'> = {
  not_applicable: 'info',
  ok: 'info',
  info_70: 'info',
  warning_85: 'warning',
  urgent_95: 'urgent',
  exceeded: 'critical',
};

/**
 * After a new income record is persisted, call this function to check if a
 * threshold notification should be written to Firestore.
 *
 * Uses deduplication: only writes a notification if the band has changed since
 * the last threshold notification stored for this user.
 */
export async function checkAndNotifyThreshold(
  input: ThresholdNotificationInput,
): Promise<ThresholdNotificationResult> {
  const monitor = buildThresholdMonitor({
    businessType: input.businessType,
    annualRevenue: input.annualRevenue,
    now: input.now,
    firstIncomeDate: input.firstIncomeDate,
  });

  if (!monitor.applies || !NOTIFICATION_BANDS.includes(monitor.band)) {
    return { notified: false, band: monitor.band };
  }

  const firestore = getFirebaseAdminFirestore();
  if (!firestore) {
    return { notified: false, band: monitor.band };
  }

  const notificationsRef = firestore
    .collection('users')
    .doc(input.userId)
    .collection('notifications');

  // Deduplication: skip if the last threshold notification for this band
  // was already written within the current calendar year.
  const year = (input.now ?? new Date()).getUTCFullYear();
  const dedupeKey = `threshold:${monitor.band}:${year}`;

  const existing = await notificationsRef
    .where('dedupeKey', '==', dedupeKey)
    .limit(1)
    .get();

  if (!existing.empty) {
    return { notified: false, band: monitor.band };
  }

  const now = input.now ?? new Date();
  const docRef = notificationsRef.doc();
  await docRef.set({
    type: 'threshold_alert',
    band: monitor.band,
    severity: BAND_SEVERITY[monitor.band],
    message: BAND_MESSAGES[monitor.band],
    annualRevenue: monitor.annualRevenue,
    ceiling: monitor.ceiling,
    percentage: monitor.percentage,
    projectedAnnualRevenue: monitor.projectedAnnualRevenue,
    businessType: input.businessType,
    dedupeKey,
    read: false,
    createdAt: now.toISOString(),
    year,
  });

  return { notified: true, band: monitor.band, notificationId: docRef.id };
}
