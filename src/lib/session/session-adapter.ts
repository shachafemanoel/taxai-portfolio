export type AnyData = Record<string, any>;

export function normalizeInvoice(doc: AnyData | null): AnyData | null {
  if (!doc) return null;
  return {
    ...doc,
    amount: doc.amount ?? 0,
    vat: doc.vat ?? 0,
    totalAmount: doc.totalAmount ?? 0,
    senderName: doc.senderName ?? 'Unknown',
    invoiceNumber: doc.invoiceNumber ?? '',
    currency: doc.currency ?? 'ILS',
    date: doc.date ?? new Date().toISOString(),
    aiStatus: doc.aiStatus ?? 'unprocessed',
    needsReview: doc.needsReview ?? false,
    taxSessionId: doc.taxSessionId ?? null,
  };
}

export function normalizeExpense(doc: AnyData | null): AnyData | null {
  if (!doc) return null;
  return {
    ...doc,
    amount: doc.amount ?? 0,
    vat: doc.vat ?? 0,
    totalAmount: doc.totalAmount ?? 0,
    description: doc.description ?? 'Unknown Expense',
    invoiceNumber: doc.invoiceNumber ?? '',
    currency: doc.currency ?? 'ILS',
    date: doc.date ?? new Date().toISOString(),
    aiStatus: doc.aiStatus ?? 'unprocessed',
    needsReview: doc.needsReview ?? false,
    taxSessionId: doc.taxSessionId ?? null,
  };
}
