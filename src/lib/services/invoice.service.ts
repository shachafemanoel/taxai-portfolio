import { AnyData } from '@/lib/session/session-adapter';
import {
  listInvoicesFirebase,
  getInvoiceFirebase,
  createInvoiceFirebase,
  updateInvoiceFirebase,
  softDeleteInvoiceFirebase,
  restoreInvoiceFirebase,
  deleteInvoiceFirebase,
} from '@/lib/firebase/app-data';
import { normalizeInvoice } from '@/lib/session/session-adapter';

export interface InvoiceServiceParams {
  userId: string;
  taxSessionId?: string;
  filters?: {
    period?: string | null;
    page?: number;
    limit?: number;
  };
}

export async function getInvoices({ userId, filters }: InvoiceServiceParams) {
  if (!userId) throw new Error('Missing userId');
  const res = await listInvoicesFirebase(userId, {
    period: filters?.period,
    page: filters?.page || 1,
    limit: filters?.limit || 50,
  });
  return {
    ...res,
    invoices: res.invoices.map((inv) => normalizeInvoice(inv)),
  };
}

export async function getInvoice({ userId }: { userId: string }, id: string) {
  if (!userId) throw new Error('Missing userId');
  const inv = await getInvoiceFirebase(userId, id);
  return normalizeInvoice(inv);
}

export async function createInvoice({ userId }: { userId: string }, data: AnyData) {
  if (!userId) throw new Error('Missing userId');
  const inv = await createInvoiceFirebase(userId, data);
  return normalizeInvoice(inv);
}

export async function updateInvoice({ userId }: { userId: string }, id: string, data: AnyData) {
  if (!userId) throw new Error('Missing userId');
  const inv = await updateInvoiceFirebase(userId, id, data);
  return normalizeInvoice(inv);
}

export async function deleteInvoice({ userId }: { userId: string }, id: string, soft = true) {
  if (!userId) throw new Error('Missing userId');
  if (soft) return await softDeleteInvoiceFirebase(userId, id);
  return await deleteInvoiceFirebase(userId, id);
}

export async function restoreInvoice({ userId }: { userId: string }, id: string) {
  if (!userId) throw new Error('Missing userId');
  const inv = await restoreInvoiceFirebase(userId, id);
  if (!inv) return null;
  return normalizeInvoice(inv as AnyData);
}
