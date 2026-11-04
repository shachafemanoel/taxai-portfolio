import { db } from '@/lib/firebase/shared';
import { performReviewAiFix } from '@/lib/review-queue/review-ai-fix';
import { performReviewAction } from '@/lib/review-queue/review-actions';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';

export async function processReviewQueueAutoResolve() {
  const firestore = db();
  if (!firestore) return { success: false, error: 'No firestore instance' };

  let processedCount = 0;
  let resolvedCount = 0;

  try {
    // 1. Fetch items that need review
    const [invoicesSnap, expensesSnap] = await Promise.all([
      firestore.collectionGroup('invoices')
        .where('needsReview', '==', true)
        .where('isDeleted', '==', false)
        .limit(50)
        .get(),
      firestore.collectionGroup('expenses')
        .where('needsReview', '==', true)
        .where('isDeleted', '==', false)
        .limit(50)
        .get()
    ]);

    const itemsToProcess = [
      ...invoicesSnap.docs.map(doc => ({ kind: 'invoice' as const, doc })),
      ...expensesSnap.docs.map(doc => ({ kind: 'expense' as const, doc }))
    ];

    // 2. Iterate and attempt to resolve
    for (const item of itemsToProcess) {
      const userId = item.doc.ref.parent.parent?.id;
      if (!userId) continue;

      const itemId = `${item.kind}:${item.doc.id}`;
      processedCount++;

      try {
        // Find suggestions
        const suggestionRes = await performReviewAiFix({
          userId,
          itemId,
        });

        // performReviewAiFix returns NextResponse. We need to get the JSON.
        const responseData = await suggestionRes.json();
        
        if (responseData.success && responseData.result) {
          const suggestedPatch = responseData.result;
          
          // Only auto-apply if there are actual fields suggested to be fixed
          if (Object.keys(suggestedPatch).length > 0) {
            
            // Re-map the AI fields back to the expected ReviewActionBody format
            const body = {
              action: 'update_fields',
              counterpartyName: suggestedPatch.counterpartyName || suggestedPatch.senderName,
              amount: suggestedPatch.amount,
              vat: suggestedPatch.vat,
              totalAmount: suggestedPatch.totalAmount,
              invoiceNumber: suggestedPatch.invoiceNumber,
              taxId: suggestedPatch.taxId || suggestedPatch.senderTaxId,
              date: suggestedPatch.date,
              currency: suggestedPatch.currency,
              category: suggestedPatch.category,
              correctionReason: 'autonomous_background_worker_auto_resolve',
            };

            const actionRes = await performReviewAction({
              userId,
              itemId,
              body,
            });

            const actionData = await actionRes.json();
            
            // If the validation passed and it's no longer needsReview, count it as resolved
            if (actionData.success && actionData.needsReview === false) {
              resolvedCount++;
            }
          }
        }
      } catch (error) {
        console.error(`Failed to process auto-resolve for item ${itemId}:`, error);
      }
    }

    return {
      success: true,
      processedCount,
      resolvedCount,
    };
  } catch (error) {
    console.error('Failed in processReviewQueueAutoResolve:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
