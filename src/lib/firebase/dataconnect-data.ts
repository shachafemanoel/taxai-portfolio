import { getFirebaseAdminDataConnect } from './admin';
import * as connector from '../dataconnect/sdk';
import { getAppDataSource } from '@/lib/env/server-app-hosting-env';

function getSelectedDataConnect() {
  if (getAppDataSource() !== 'dataconnect') {
    return null;
  }
  return getFirebaseAdminDataConnect(connector.connectorConfig as any);
}

export async function getUserProfile(userId: string) {
  // Not implemented in new schema, but can be added if needed
  return null;
}

export async function syncUserProfile(userId: string, profile: { displayName: string; email?: string }) {
  const dc = getSelectedDataConnect();
  if (!dc) return null;
  const result = await connector.upsertUser(dc as any, {
    uid: userId,
    email: profile.email || '',
    name: profile.displayName,
  });
  return result.data.user_upsert;
}

export async function listInvoices(userId: string, periodStart?: Date, periodEnd?: Date) {
  const dc = getSelectedDataConnect();
  if (!dc) return [];
  const result = await connector.listInvoicesByUser(dc as any, { uid: userId });
  let invoices = result.data.invoices;
  if (periodStart) {
    invoices = invoices.filter(inv => new Date(inv.date) >= periodStart);
  }
  if (periodEnd) {
    invoices = invoices.filter(inv => new Date(inv.date) < periodEnd);
  }
  return invoices;
}

export async function createInvoice(data: connector.CreateInvoiceVariables) {
  const dc = getSelectedDataConnect();
  if (!dc) throw new Error('Data Connect not initialized');
  const result = await connector.createInvoice(dc as any, data);
  return result.data.invoice_insert;
}

export async function updateInvoice(data: any) {
  const dc = getSelectedDataConnect();
  if (!dc) throw new Error('Data Connect not initialized');
  const result = await connector.updateInvoice(dc as any, data);
  return result.data.invoice_update;
}

export async function listExpenses(userId: string, periodStart?: Date, periodEnd?: Date) {
  const dc = getSelectedDataConnect();
  if (!dc) return [];
  const result = await connector.listExpensesByUser(dc as any, { uid: userId });
  let expenses = result.data.expenses;
  if (periodStart) {
    expenses = expenses.filter(exp => new Date(exp.date) >= periodStart);
  }
  if (periodEnd) {
    expenses = expenses.filter(exp => new Date(exp.date) < periodEnd);
  }
  return expenses;
}

export async function createExpense(data: connector.CreateExpenseVariables) {
  const dc = getSelectedDataConnect();
  if (!dc) throw new Error('Data Connect not initialized');
  const result = await connector.createExpense(dc as any, data);
  return result.data.expense_insert;
}

export async function updateExpense(data: any) {
  const dc = getSelectedDataConnect();
  if (!dc) throw new Error('Data Connect not initialized');
  const result = await connector.updateExpense(dc as any, data);
  return result.data.expense_update;
}
