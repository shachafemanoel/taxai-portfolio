import { Buffer } from 'node:buffer';
import { PassThrough } from 'node:stream';
import archiver from 'archiver';
import type { AccountantPackageIssue, AccountantPackageReadiness } from '@/lib/documents/document-record';

export type PackageKind = 'income' | 'expense' | 'supporting';
export type AccountantPackageMode = 'draft' | 'final';
export type AccountantPackageDestination = 'google_drive' | 'zip';

export interface NormalizedAccountantPackageRequest {
  period: string;
  taxSessionId?: string;
  mode: AccountantPackageMode;
  destinations: AccountantPackageDestination[];
}

export function normalizeAccountantPackageRequest(body: Record<string, unknown>): NormalizedAccountantPackageRequest {
  const period = String(body.period ?? '').trim();
  const taxSessionId = String(body.tax_session_id ?? body.taxSessionId ?? '').trim() || undefined;
  const destinations: AccountantPackageDestination[] = Array.isArray(body.destinations)
    ? body.destinations.filter((item): item is AccountantPackageDestination => item === 'google_drive' || item === 'zip')
    : ['google_drive', 'zip'];
  return {
    period,
    ...(taxSessionId ? { taxSessionId } : {}),
    mode: body.mode === 'final' ? 'final' : 'draft',
    destinations,
  };
}

export interface SourceFile {
  id: string;
  role: string;
  fileName: string;
  mimeType: string;
  checksum: string;
  size: number;
  storageProvider: 'firebase_storage' | 'google_drive' | 'none';
  storagePath: string | null;
  storageUrl: string | null;
  driveFileId: string | null;
}

export interface PackageDocument {
  id: string;
  kind: PackageKind;
  status: string;
  documentType: string;
  date: string | null;
  counterparty: string | null;
  taxId: string | null;
  documentNumber: string | null;
  category: string | null;
  net: number;
  vat: number;
  gross: number;
  withholdingTax: number;
  netPayment: number | null;
  currency: string;
  duplicate: boolean;
  evidenceConflicts: string[];
  files: SourceFile[];
  reviewIssues: string[];
}

export const ACCOUNTANT_PACKAGE_FOLDERS: Record<PackageKind, string> = {
  income: '01 הכנסות',
  expense: '02 הוצאות',
  supporting: '03 מסמכי תמיכה',
};

function periodParts(period: string) {
  const matches = period.match(/(\d{4})-(\d{2})(?:\/(\d{4})-(\d{2}))?/);
  if (!matches) return null;
  const startYear = Number(matches[1]);
  const startMonth = Number(matches[2]);
  const endYear = Number(matches[3] ?? matches[1]);
  const endMonth = Number(matches[4] ?? matches[2]);
  if (startMonth < 1 || startMonth > 12 || endMonth < 1 || endMonth > 12) return null;
  return {
    start: new Date(Date.UTC(startYear, startMonth - 1, 1)),
    endExclusive: new Date(Date.UTC(endYear, endMonth, 1)),
    startYear,
    startMonth,
    endYear,
    endMonth,
  };
}

function monthLabel(month: number) {
  return [
    '', 'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
    'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
  ][month] ?? String(month);
}

export function packageFolderName(period: string) {
  const parts = periodParts(period);
  if (!parts) return `דיווח מס ${period}`;
  if (parts.startYear === parts.endYear && parts.startMonth === parts.endMonth) {
    return `דיווח מס ${monthLabel(parts.startMonth)} ${parts.startYear}`;
  }
  const year = parts.startYear === parts.endYear ? String(parts.startYear) : `${parts.startYear}-${parts.endYear}`;
  return `דיווח מס ${monthLabel(parts.startMonth)}-${monthLabel(parts.endMonth)} ${year}`;
}

export function isOutsidePackagePeriod(date: string | null, period: string) {
  const parts = periodParts(period);
  if (!date || !parts) return false;
  const candidate = new Date(`${date}T00:00:00Z`);
  return candidate < parts.start || candidate >= parts.endExclusive;
}

function issue(code: string, message: string, documentId?: string): AccountantPackageIssue {
  return { code, message, ...(documentId ? { documentId } : {}) };
}

function rounded(value: number) {
  return Math.round(value * 100) / 100;
}

export function buildReadiness(
  period: string,
  documents: PackageDocument[],
  missingDocuments: Array<{ id: string; message: string }> = [],
): AccountantPackageReadiness {
  const blockers: AccountantPackageIssue[] = missingDocuments.map((missing) =>
    issue('required_document_missing', missing.message, missing.id));
  const warnings: AccountantPackageIssue[] = [];
  const included = documents.filter((doc) => !isOutsidePackagePeriod(doc.date, period));

  for (const doc of documents) {
    if (isOutsidePackagePeriod(doc.date, period)) {
      warnings.push(issue('outside_period', 'המסמך מחוץ לתקופת הדיווח ואינו נכלל בסכומים.', doc.id));
      continue;
    }
    if (!['approved', 'processed', 'ready_to_approve'].includes(doc.status)) blockers.push(issue('needs_review', 'המסמך טרם אושר.', doc.id));
    if (doc.kind !== 'supporting') {
      if (!doc.counterparty) blockers.push(issue('counterparty_missing', 'חסר שם צד לעסקה.', doc.id));
      if (!doc.documentNumber) blockers.push(issue('document_number_missing', 'חסר מספר מסמך.', doc.id));
      if (!doc.date) blockers.push(issue('date_missing', 'חסר תאריך מסמך.', doc.id));
      if (doc.gross <= 0) blockers.push(issue('total_missing', 'חסר סכום כולל תקין.', doc.id));
      if (Math.abs(doc.net + doc.vat - doc.gross) > 1) blockers.push(issue('amount_mismatch', 'נטו ומע״מ אינם תואמים לסכום הכולל.', doc.id));
    }
    if (doc.documentType === 'unknown') blockers.push(issue('document_type_unknown', 'סוג המסמך אינו ידוע.', doc.id));
    if (doc.duplicate) blockers.push(issue('duplicate_unresolved', 'נמצאה כפילות שלא נפתרה.', doc.id));
    if (doc.evidenceConflicts.length > 0) blockers.push(issue('evidence_conflict', 'קיימת סתירה בין קבצי המקור.', doc.id));
    if (doc.files.length === 0) blockers.push(issue('source_missing', 'קובץ המקור חסר.', doc.id));
    for (const file of doc.files) {
      if (file.mimeType === 'text/html' || file.mimeType === 'application/octet-stream') warnings.push(issue('manual_source_review', 'המקור נשמר בבטחה ונדרש לעיון ידני; תוכנו אינו מורץ.', doc.id));
      if (file.role === 'unknown') warnings.push(issue('file_role_unknown', 'תפקיד אחד מקבצי המקור אינו ידוע.', doc.id));
    }
  }

  const income = included.filter((doc) => doc.kind === 'income');
  const expenses = included.filter((doc) => doc.kind === 'expense');
  const supporting = included.filter((doc) => doc.kind === 'supporting');
  const total = (rows: PackageDocument[], key: 'net' | 'vat' | 'gross' | 'withholdingTax') => rounded(rows.reduce((sum, row) => sum + row[key], 0));

  return {
    readyForFinal: blockers.length === 0,
    blockers,
    warnings,
    counts: {
      income: income.length,
      expenses: expenses.length,
      supporting: supporting.length,
      needsReview: documents.filter((doc) => !['approved', 'processed', 'ready_to_approve'].includes(doc.status)).length,
      duplicates: documents.filter((doc) => doc.duplicate).length,
      outsidePeriod: documents.filter((doc) => isOutsidePackagePeriod(doc.date, period)).length,
      missingDocuments: missingDocuments.length,
    },
    totals: {
      incomeNet: total(income, 'net'),
      incomeVat: total(income, 'vat'),
      incomeGross: total(income, 'gross'),
      expenseNet: total(expenses, 'net'),
      expenseVat: total(expenses, 'vat'),
      expenseGross: total(expenses, 'gross'),
      withholdingTax: total(included, 'withholdingTax'),
      netVat: rounded(total(income, 'vat') - total(expenses, 'vat')),
    },
  };
}

export async function buildZipArchive(entries: Array<{ path: string; buffer: Buffer }>) {
  const output = new PassThrough();
  const chunks: Buffer[] = [];
  output.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
  const done = new Promise<Buffer>((resolve, reject) => {
    output.on('end', () => resolve(Buffer.concat(chunks)));
    output.on('error', reject);
  });
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.on('error', (error) => output.destroy(error));
  archive.pipe(output);
  for (const entry of entries) archive.append(entry.buffer, { name: entry.path });
  await archive.finalize();
  return done;
}
