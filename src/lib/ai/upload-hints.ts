import {
  getSupplierInvoiceHintFirestore,
  saveSupplierInvoiceHintFirestore,
} from '@/lib/firebase/firestore-repository';

const MAX_NORM = 200;

export function normalizeSupplierNameKey(name: string | undefined | null): string {
  const s = (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/["״'"]/g, '');
  const key = s.slice(0, MAX_NORM);
  return key || '_unknown_';
}

function taxKey(taxId: string | undefined | null): string {
  return (taxId || '').trim().slice(0, 32);
}

export async function getSupplierInvoiceHint(
  userId: string,
  senderName: string | undefined | null,
  senderTaxId: string | undefined | null,
): Promise<string | null> {
  const nameNorm = normalizeSupplierNameKey(senderName);
  const tax = taxKey(senderTaxId);
  return getSupplierInvoiceHintFirestore(userId, nameNorm, tax);
}

export async function saveSupplierInvoiceHint(
  userId: string,
  senderName: string | undefined | null,
  senderTaxId: string | undefined | null,
  invoiceNumber: string | null | undefined,
): Promise<void> {
  const inv = invoiceNumber?.trim();
  if (!inv) return;
  const nameNorm = normalizeSupplierNameKey(senderName);
  const tax = taxKey(senderTaxId);
  await saveSupplierInvoiceHintFirestore(userId, nameNorm, tax, inv);
}
