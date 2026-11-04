import { AnyData } from '@/lib/session/session-adapter';
import {
  listExpensesFirebase,
  getExpenseFirebase,
  createExpenseFirebase,
  updateExpenseFirebase,
  softDeleteExpenseFirebase,
  restoreExpenseFirebase,
  deleteExpenseFirebase,
} from '@/lib/firebase/app-data';
import { normalizeExpense } from '@/lib/session/session-adapter';

export interface ExpenseServiceParams {
  userId: string;
  taxSessionId?: string;
  filters?: {
    period?: string | null;
    page?: number;
    limit?: number;
  };
}

export async function getExpenses({ userId, filters }: ExpenseServiceParams) {
  if (!userId) throw new Error('Missing userId');
  const res = await listExpensesFirebase(userId, {
    period: filters?.period,
    page: filters?.page || 1,
    limit: filters?.limit || 50,
  });
  return {
    ...res,
    expenses: res.expenses.map((exp) => normalizeExpense(exp)),
  };
}

export async function getExpense({ userId }: { userId: string }, id: string) {
  if (!userId) throw new Error('Missing userId');
  const exp = await getExpenseFirebase(userId, id);
  return normalizeExpense(exp);
}

export async function createExpense({ userId }: { userId: string }, data: AnyData) {
  if (!userId) throw new Error('Missing userId');
  const exp = await createExpenseFirebase(userId, data);
  return normalizeExpense(exp);
}

export async function updateExpense({ userId }: { userId: string }, id: string, data: AnyData) {
  if (!userId) throw new Error('Missing userId');
  const exp = await updateExpenseFirebase(userId, id, data);
  return normalizeExpense(exp);
}

export async function deleteExpense({ userId }: { userId: string }, id: string, soft = true) {
  if (!userId) throw new Error('Missing userId');
  if (soft) return await softDeleteExpenseFirebase(userId, id);
  return await deleteExpenseFirebase(userId, id);
}

export async function restoreExpense({ userId }: { userId: string }, id: string) {
  if (!userId) throw new Error('Missing userId');
  const exp = await restoreExpenseFirebase(userId, id);
  if (!exp) return null;
  return normalizeExpense(exp as AnyData);
}
