import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';

const MAX_ITEMS = 50;

/**
 * GET /api/mobile/documents/pending
 *
 * Returns up to 50 documents that need user attention:
 *   - needsReview === true (failed extraction, VAT issues, missing fields)
 *   - isDeleted !== true
 *
 * Response: { invoices: [...], expenses: [...], total: number }
 * All amounts are in ILS.
 */
export const GET = withMobileApiAuth(async (req, user) => {
  try {
    const db = getFirebaseAdminFirestore()!;
    const userRef = db.collection('users').doc(user.id);

    const [invoiceSnap, expenseSnap] = await Promise.all([
      userRef.collection('invoices')
        .where('isDeleted', '==', false)
        .where('needsReview', '==', true)
        .orderBy('date', 'desc')
        .limit(MAX_ITEMS)
        .get(),
      userRef.collection('expenses')
        .where('isDeleted', '==', false)
        .where('needsReview', '==', true)
        .orderBy('date', 'desc')
        .limit(MAX_ITEMS)
        .get(),
    ]);

    const invoices = invoiceSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        type: 'invoice' as const,
        supplier_name: d.customerName ?? d.supplierName ?? null,
        date: d.date ?? null,
        total_amount_ils: d.totalAmount != null ? Number(d.totalAmount) : null,
        vat_amount_ils: d.vat != null ? Number(d.vat) : null,
        review_reasons: Array.isArray(d.reviewReasons) ? d.reviewReasons : [],
        status: d.status ?? null,
        storage_url: d.storageUrl ?? null,
      };
    });

    const expenses = expenseSnap.docs.map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        type: 'expense' as const,
        supplier_name: d.supplierName ?? null,
        date: d.date ?? null,
        total_amount_ils: d.totalAmount != null ? Number(d.totalAmount) : null,
        vat_amount_ils: d.vat != null ? Number(d.vat) : null,
        review_reasons: Array.isArray(d.reviewReasons) ? d.reviewReasons : [],
        status: d.status ?? null,
        storage_url: d.storageUrl ?? null,
      };
    });

    return successResponse({
      invoices,
      expenses,
      total: invoices.length + expenses.length,
    });
  } catch (error) {
    const clientError = toClientErrorPayload(error, 'Failed to load pending documents');
    if (clientError.status >= 500) {
      logInternalError('GET /api/mobile/documents/pending', error);
    }
    return errorResponse('INTERNAL_ERROR', clientError.message, undefined, clientError.status);
  }
});
