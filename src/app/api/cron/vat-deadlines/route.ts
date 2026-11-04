import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase/shared';
import { isAuthorizedCronRequest } from '@/lib/api/cron-auth';
import { runVatAutoDraft } from '@/lib/automation/vat-auto-draft';

export const maxDuration = 300; 

/**
 * Periodically invoked cron job to check if tax sessions are past due (e.g., the 15th of the month)
 * and draft VAT reports for human approval. This cron must never submit to SHAAM.
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return NextResponse.json({ success: false, error: 'CRON_SECRET is not configured' }, { status: 503 });
  }
  if (!isAuthorizedCronRequest(request, cronSecret)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const firestore = db();
  if (!firestore) return NextResponse.json({ success: false, error: 'No firestore instance' }, { status: 500 });

  let processedCount = 0;
  let draftedCount = 0;
  let skippedCount = 0;
  let errorsCount = 0;

  try {
    // Only open sessions can become draft_ready. Approval/lock/share remains user-driven.
    const sessionsSnap = await firestore.collectionGroup('taxSessions')
      .where('status', '==', 'open')
      .get();

    const now = new Date();
    // In Israel, VAT is typically due on the 15th of the month following the period end.
    // For automation, we will submit if we are 1 day before the deadline or past it.
    // periodEnd is the first day of the next period (e.g., Feb 1 for Jan period).
    
    for (const doc of sessionsSnap.docs) {
      const session = doc.data();
      const userId = session.userId;
      const periodStart = toDate(session.periodStart);
      const periodEnd = toDate(session.periodEnd);
      
      if (!userId || !periodStart || !periodEnd) continue;

      // The deadline is 15th of the month containing periodEnd.
      const deadline = new Date(periodEnd.getUTCFullYear(), periodEnd.getUTCMonth(), 15);
      
      // If we are within 3 days of the deadline (e.g., 12th or later)
      const triggerThreshold = new Date(deadline.getTime() - 3 * 24 * 60 * 60 * 1000);

      if (now >= triggerThreshold && now <= new Date(deadline.getTime() + 10 * 24 * 60 * 60 * 1000)) {
        processedCount++;
        
        const outcome = await runVatAutoDraft(userId, {
          id: doc.id,
          businessId: typeof session.businessId === 'string' ? session.businessId : userId,
          periodStart,
          periodEnd,
        });

        switch (outcome.status) {
          case 'succeeded':
            draftedCount++;
            break;
          case 'failed':
            errorsCount++;
            break;
          case 'skipped':
          case 'already_ran':
            skippedCount++;
            break;
          default: {
            const exhaustiveCheck: never = outcome;
            throw new Error(`Unhandled VAT draft outcome: ${String(exhaustiveCheck)}`);
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      processedCount,
      draftedCount,
      skippedCount,
      errorsCount
    });

  } catch (error) {
    console.error('Failed in VAT deadlines cron:', error);
    return NextResponse.json({ success: false, error: 'Internal Server Error' }, { status: 500 });
  }
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (value && typeof value === 'object' && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}
