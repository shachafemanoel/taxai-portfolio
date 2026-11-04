import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';

// Issue types that can be applied without a selectedCorrection (safe metadata only).
const SAFE_AUTO_APPLY_TYPES = new Set([
  'missing_is_deleted',
  'active_deleted_at_not_null',
  'missing_deleted_at',
  'missing_updated_at',
  'missing_vat_period',
  'missing_reporting_period',
  'wrong_period',
]);

// Fields that are never allowed to change without an explicit selectedCorrection.
const FINANCIAL_FIELDS = new Set([
  'totalAmount', 'amount', 'subtotal', 'vat', 'vatAmount', 'withholdingTax',
  'invoiceNumber', 'date', 'invoiceDate', 'senderTaxId', 'supplierTaxId',
  'customerTaxId', 'incomeOrExpense', 'currency', 'allocationNumber',
]);

export const POST = withMobileApiAuth(async (req, user, ctx) => {
  const rawParams = ctx?.params;
  const resolvedParams = rawParams instanceof Promise ? await rawParams : rawParams;
  const issueId = resolvedParams?.issueId as string | undefined;
  if (!issueId) return errorResponse('INVALID_REQUEST', 'issueId is required', undefined, 400);

  const db = getFirebaseAdminFirestore();
  if (!db) return errorResponse('SERVER_ERROR', 'Firestore not available', undefined, 500);

  const body = await req.json().catch(() => ({})) as {
    confirmed?: boolean;
    selectedCorrection?: Record<string, unknown>;
  };

  if (body.confirmed !== true) {
    return errorResponse('CONFIRMATION_REQUIRED', 'confirmed must be true to apply a repair', undefined, 400);
  }

  const issueRef = db.collection('users').doc(user.id).collection('dataRepairIssues').doc(issueId);
  const issueSnap = await issueRef.get();
  if (!issueSnap.exists) return errorResponse('NOT_FOUND', 'Issue not found', undefined, 404);

  const issue = issueSnap.data()!;
  if (issue.status !== 'open') {
    return errorResponse('INVALID_STATE', `Issue is already ${issue.status}`, undefined, 409);
  }

  const collection = issue.collection as 'invoices' | 'expenses';
  const recordId = issue.recordId as string;

  // Verify the target record exists and is not deleted.
  const record = collection === 'invoices'
    ? await getInvoiceFirebase(user.id, recordId)
    : await getExpenseFirebase(user.id, recordId);

  if (!record) return errorResponse('NOT_FOUND', 'Target record not found', undefined, 404);
  if ((record as Record<string, unknown>).isDeleted === true) {
    return errorResponse('INVALID_STATE', 'Target record is deleted; cannot apply repair', undefined, 409);
  }

  const issueType = issue.issueType as string;
  const isSafeType = SAFE_AUTO_APPLY_TYPES.has(issueType);

  // Build the patch from selectedCorrection (if provided) or from meta.correction (for safe types).
  let patch: Record<string, unknown> = {};

  if (body.selectedCorrection) {
    // Validate: financial fields require explicit selectedCorrection, which is present — allow.
    // Non-financial fields can always be patched.
    patch = body.selectedCorrection;
  } else if (isSafeType && issue.meta?.correction) {
    patch = issue.meta.correction as Record<string, unknown>;
  } else if (!isSafeType) {
    return errorResponse(
      'CONFIRMATION_REQUIRED',
      'selectedCorrection is required for financial or identity field repairs',
      undefined,
      400,
    );
  }

  // Guard: if no selectedCorrection was provided, ensure no financial fields are being changed.
  if (!body.selectedCorrection) {
    const touchedFinancial = Object.keys(patch).filter((k) => FINANCIAL_FIELDS.has(k));
    if (touchedFinancial.length > 0) {
      return errorResponse(
        'CONFIRMATION_REQUIRED',
        `selectedCorrection required to change financial fields: ${touchedFinancial.join(', ')}`,
        undefined,
        400,
      );
    }
  }

  if (Object.keys(patch).length === 0) {
    // No correction to apply — just mark resolved.
    await issueRef.update({ status: 'resolved', resolvedAt: new Date().toISOString() });
    return successResponse({ ok: true, issueId, status: 'resolved', fieldsChanged: 0 });
  }

  const now = new Date().toISOString();
  const recordRef = db.collection('users').doc(user.id).collection(collection).doc(recordId);

  // Build old-value map for audit trail.
  const oldValues: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) {
    oldValues[key] = (record as Record<string, unknown>)[key] ?? null;
  }

  // Apply patch + write audit event atomically.
  const batch = db.batch();
  batch.update(recordRef, {
    ...patch,
    updatedAt: now,
    'fixMeta.repairType': issueType,
    'fixMeta.source': 'user_repair_apply',
    'fixMeta.appliedAt': now,
    'fixMeta.confirmedBy': user.id,
    'fixMeta.oldValues': oldValues,
    'fixMeta.newValues': patch,
    'fixMeta.deterministic': isSafeType && !body.selectedCorrection,
  });
  batch.update(issueRef, { status: 'resolved', resolvedAt: now });
  // Append audit event.
  const auditRef = db.collection('users').doc(user.id).collection('auditEvents').doc();
  batch.set(auditRef, {
    eventType: 'repair_applied',
    collection,
    recordId,
    issueId,
    issueType,
    oldValues,
    newValues: patch,
    appliedAt: now,
    appliedBy: user.id,
  });
  await batch.commit();

  return successResponse({ ok: true, issueId, status: 'resolved', fieldsChanged: Object.keys(patch).length });
});
