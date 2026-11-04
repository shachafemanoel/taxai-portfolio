import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';

const PAGE_LIMIT = 50;
const MAX_LIMIT = 100;

/**
 * Cursor encoding: base64url of JSON { detectedAt: string, id: string }
 * Matches the pull-v2 cursor pattern for consistency.
 */
function decodeCursor(raw: string | null): { detectedAt: string; id: string } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf-8'));
    if (typeof parsed.detectedAt === 'string' && typeof parsed.id === 'string') return parsed;
  } catch {}
  return null;
}

function encodeCursor(detectedAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ detectedAt, id })).toString('base64url');
}

export const GET = withMobileApiAuth(async (req, user) => {
  const db = getFirebaseAdminFirestore();
  if (!db) return errorResponse('SERVER_ERROR', 'Firestore not available', undefined, 500);

  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status') ?? 'open'; // open | resolved | dismissed | all
  const limit = Math.min(parseInt(searchParams.get('limit') ?? String(PAGE_LIMIT), 10), MAX_LIMIT);
  const cursorRaw = searchParams.get('cursor') ?? null;
  const cursor = decodeCursor(cursorRaw);

  const col = db.collection('users').doc(user.id).collection('dataRepairIssues');

  let baseQuery: FirebaseFirestore.Query = col.orderBy('detectedAt', 'desc').orderBy('__name__', 'desc');
  if (status !== 'all') {
    baseQuery = col.where('status', '==', status).orderBy('detectedAt', 'desc').orderBy('__name__', 'desc');
  }

  // Apply cursor for stable pagination
  if (cursor) {
    baseQuery = baseQuery.startAfter(cursor.detectedAt, cursor.id);
  }

  try {
    // Fetch one extra to detect hasMore, plus a count of the full filtered set
    const [pageSnap, countSnap] = await Promise.all([
      baseQuery.limit(limit + 1).get(),
      status !== 'all'
        ? col.where('status', '==', status).count().get()
        : col.count().get(),
    ]);

    const hasMore = pageSnap.docs.length > limit;
    const docs = hasMore ? pageSnap.docs.slice(0, limit) : pageSnap.docs;
    const total = countSnap.data().count;

    const issues = docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        collection: data.collection as string,
        recordId: data.recordId as string,
        issueType: data.issueType as string,
        severity: data.severity as string,
        message: data.message as string,
        suggestedAction: (data.suggestedAction as string | undefined) ?? null,
        detectedAt: data.detectedAt as string,
        resolvedAt: (data.resolvedAt as string | null) ?? null,
        status: data.status as string,
        meta: (data.meta as Record<string, unknown> | undefined) ?? null,
      };
    });

    const lastDoc = docs[docs.length - 1];
    const nextCursor = hasMore && lastDoc
      ? encodeCursor(lastDoc.data().detectedAt as string, lastDoc.id)
      : null;

    return successResponse({ issues, total, hasMore, nextCursor });
  } catch (err) {
    return errorResponse('REPAIR_ISSUES_FETCH_FAILED', 'Failed to fetch repair issues', undefined, 500);
  }
});

export const POST = withMobileApiAuth(async (req, user) => {
  const db = getFirebaseAdminFirestore();
  if (!db) return errorResponse('SERVER_ERROR', 'Firestore not available', undefined, 500);

  const body = await req.json().catch(() => ({})) as { issueId?: string; action?: string };
  const { issueId, action } = body;

  if (!issueId || !action) {
    return errorResponse('INVALID_REQUEST', 'issueId and action are required', undefined, 400);
  }

  if (action !== 'resolve' && action !== 'dismiss') {
    return errorResponse('INVALID_REQUEST', 'action must be resolve or dismiss', undefined, 400);
  }

  try {
    const ref = db.collection('users').doc(user.id).collection('dataRepairIssues').doc(issueId);
    const snap = await ref.get();
    if (!snap.exists) return errorResponse('NOT_FOUND', 'Issue not found', undefined, 404);

    // CAS check — only allow transitioning from 'open' to prevent races
    const currentStatus = snap.data()?.status;
    if (currentStatus !== 'open') {
      return errorResponse(
        'CONFLICT',
        `Issue is already in status '${currentStatus}' and cannot be ${action === 'resolve' ? 'resolved' : 'dismissed'} again`,
        undefined,
        409,
      );
    }

    await ref.update({
      status: action === 'resolve' ? 'resolved' : 'dismissed',
      resolvedAt: new Date().toISOString(),
    });

    return successResponse({ ok: true, issueId, status: action === 'resolve' ? 'resolved' : 'dismissed' });
  } catch (err) {
    return errorResponse('REPAIR_ISSUE_UPDATE_FAILED', 'Failed to update repair issue', undefined, 500);
  }
});
