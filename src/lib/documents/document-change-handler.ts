/**
 * Chain of Responsibility — fires after every invoice/expense write.
 * Step 1: Persist (done by caller)
 * Step 2: Derive VAT period from document date
 * Step 3: Recalculate VAT for that period (best-effort, non-blocking)
 * Step 4: Snapshot saved inside generateVatReport automatically
 * Step 5: Invalidate Next.js route cache
 */
import 'server-only';

export type DocumentChangeKind = 'invoice' | 'expense';
export type DocumentChangeType = 'created' | 'updated' | 'soft_deleted';

export interface DocumentChangeEvent {
  type: DocumentChangeType;
  kind: DocumentChangeKind;
  userId: string;
  entityId: string;
  /** ISO date string from the document — used to derive VAT period */
  date: string;
}

export async function onDocumentChange(event: DocumentChangeEvent): Promise<void> {
  const { revalidatePath } = await import('next/cache');

  // Invalidate Next.js cache immediately (synchronous intent, fast)
  try {
    revalidatePath('/dashboard');
    revalidatePath('/api/mobile/vat/session');
    revalidatePath('/api/vat/report');
  } catch {
    // revalidatePath is a no-op outside of a request context (e.g. scripts)
  }

  // Recalculate VAT for the affected period — fire-and-forget, never blocks the write
  void recalculateVatForDocument(event).catch((err) =>
    console.warn('[document-change] VAT recalc failed:', err),
  );
}

async function recalculateVatForDocument(event: DocumentChangeEvent): Promise<void> {
  try {
    const date = new Date(event.date);
    if (Number.isNaN(date.getTime())) return;

    const { getVatConfiguration, generateVatReport } = await import('@/lib/vat/service');
    const { getBimonthlyPeriod } = await import('@/lib/vat/calculator');

    const config = await getVatConfiguration(event.userId);
    const reportingPeriod = config?.reportingPeriod ?? 'bimonthly';

    const period =
      reportingPeriod === 'monthly'
        ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
        : getBimonthlyPeriod(date);

    await generateVatReport(event.userId, period);
  } catch (err) {
    console.warn('[document-change] recalculateVatForDocument failed:', err);
  }
}
