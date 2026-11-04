import {
  getInvoiceFirebase,
  getExpenseFirebase,
  createInvoiceFirebase,
  createExpenseFirebase,
  deleteInvoiceFirebase,
  deleteExpenseFirebase,
} from '@/lib/firebase/app-data';
import { storeExpenseWithEmbedding, storeInvoiceWithEmbedding } from '@/lib/ai/rag';

// Typed shapes for what app-data returns (superset — extra fields are ignored).
type FirebaseInvoice = {
  id: string;
  senderName?: string;
  senderEmail?: string;
  amount?: number;
  vat?: number;
  totalAmount?: number;
  withholdingTax?: number | null;
  invoiceNumber?: string | null;
  senderTaxId?: string | null;
  currency?: string;
  date: string;
  period?: string;
  category?: string | null;
  contentRaw?: string | null;
  gmailMessageId?: string | null;
  driveFileId?: string | null;
  driveFileUrl?: string | null;
  pdfUrl?: string | null;
  aiStatus?: string | null;
};

type FirebaseExpense = {
  id: string;
  description?: string;
  senderEmail?: string | null;
  amount?: number;
  vat?: number;
  totalAmount?: number;
  withholdingTax?: number | null;
  invoiceNumber?: string | null;
  supplierTaxId?: string | null;
  currency?: string;
  date: string;
  category?: string | null;
  contentRaw?: string | null;
  gmailMessageId?: string | null;
  driveFileId?: string | null;
  imageUrl?: string | null;
  aiStatus?: string | null;
};

function normalizeSenderForExpense(raw: string): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m = s.toLowerCase().match(/<([^>]+)>/);
  return (m ? m[1] : s).toLowerCase().trim() || null;
}

/**
 * Move a record between income (Invoice) and expense (Expense) after misclassification.
 */
export async function reclassifyUserRecord(
  userId: string,
  from: 'invoice' | 'expense',
  id: string,
): Promise<{ newId: string; newKind: 'invoice' | 'expense' }> {
  if (from === 'invoice') {
    const inv = (await getInvoiceFirebase(userId, id)) as unknown as FirebaseInvoice | null;
    if (!inv) throw new Error('NOT_FOUND');
    const contentRaw = inv.contentRaw ?? '';
    const date = new Date(inv.date);
    const created = await createExpenseFirebase(userId, {
      description: inv.senderName || 'לא ידוע',
      senderEmail: normalizeSenderForExpense(inv.senderEmail || '') || '',
      amount: Number(inv.amount || 0),
      vat: Number(inv.vat || 0),
      totalAmount: Number(inv.totalAmount || 0),
      withholdingTax: inv.withholdingTax != null ? Number(inv.withholdingTax) : null,
      invoiceNumber: inv.invoiceNumber ?? null,
      supplierTaxId: inv.senderTaxId ?? null,
      currency: inv.currency || 'ILS',
      date,
      category: inv.category ?? null,
      contentRaw: inv.contentRaw ?? null,
      gmailMessageId: inv.gmailMessageId ?? null,
      driveFileId: inv.driveFileId ?? null,
      imageUrl: inv.driveFileUrl || inv.pdfUrl || null,
      aiStatus: inv.aiStatus ?? 'MANUAL_REVIEW',
    });
    await deleteInvoiceFirebase(userId, id);
    if (contentRaw.trim()) {
      try {
        await storeExpenseWithEmbedding(created.id, contentRaw, userId);
      } catch {
        /* non-fatal */
      }
    }
    return { newId: created.id, newKind: 'expense' };
  }

  const exp = (await getExpenseFirebase(userId, id)) as unknown as FirebaseExpense | null;
  if (!exp) throw new Error('NOT_FOUND');
  const contentRaw = exp.contentRaw ?? '';
  const date = new Date(exp.date);
  const period = date.toISOString().slice(0, 7);
  const created = await createInvoiceFirebase(userId, {
    senderEmail: String(exp.senderEmail || ''),
    senderName: exp.description || 'לא ידוע',
    amount: Number(exp.amount || 0),
    vat: Number(exp.vat || 0),
    totalAmount: Number(exp.totalAmount || 0),
    withholdingTax: exp.withholdingTax != null ? Number(exp.withholdingTax) : null,
    invoiceNumber: exp.invoiceNumber ?? null,
    senderTaxId: exp.supplierTaxId ?? null,
    currency: exp.currency || 'ILS',
    date,
    period,
    category: exp.category ?? null,
    contentRaw: exp.contentRaw ?? null,
    gmailMessageId: exp.gmailMessageId ?? null,
    driveFileId: exp.driveFileId ?? null,
    driveFileUrl: exp.imageUrl ?? null,
    aiStatus: exp.aiStatus ?? 'MANUAL_REVIEW',
  });
  await deleteExpenseFirebase(userId, id);
  if (contentRaw.trim()) {
    try {
      await storeInvoiceWithEmbedding(created.id, contentRaw, userId);
    } catch {
      /* non-fatal */
    }
  }
  return { newId: created.id, newKind: 'invoice' };
}
