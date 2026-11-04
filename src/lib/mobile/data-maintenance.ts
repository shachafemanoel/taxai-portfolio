import {
  listInvoicesFirebase,
  listExpensesFirebase,
} from '@/lib/firebase/app-data';
import { getFirebaseAdminFirestore } from '@/lib/firebase/admin';
import { isSoftDeletedRecord } from '@/lib/records/soft-delete';
import { getBimonthlyPeriod } from '@/lib/vat/calculator';

export type AuditIssueSeverity = 'critical' | 'warning' | 'info';
export type AuditIssueType =
  | 'duplicate_cluster'
  | 'impossible_vat'
  | 'missing_tax_session'
  | 'missing_vat_period'
  | 'missing_tax_id'
  | 'missing_date'
  | 'missing_is_deleted'
  | 'missing_reporting_period'
  | 'legacy_vat_period_format'
  | 'deleted_missing_deleted_at'
  | 'ios_missing_remote_id'
  | 'deleted_in_report'
  | 'linked_to_deleted_scan_job'
  | 'checksum_without_source_id';

export type AuditIssue = {
  issueType: AuditIssueType;
  severity: AuditIssueSeverity;
  recordId: string;
  recordType: 'invoice' | 'expense';
  suggestedAction: string;
  safeAutoFixAvailable: boolean;
  requiresConfirmation: boolean;
  meta?: Record<string, unknown>;
};

export type AuditResult = {
  ok: boolean;
  counts: {
    invoicesScanned: number;
    expensesScanned: number;
    issues: number;
  };
  issues: AuditIssue[];
};

function vatExpected(subtotal: number | null | undefined, vatRate = 0.18): number | null {
  if (!subtotal || subtotal <= 0) return null;
  return Math.round(subtotal * vatRate * 100) / 100;
}

function isVatMismatch(record: Record<string, unknown>): boolean {
  const subtotal = Number(record.amount ?? record.subtotal ?? 0);
  const vat = Number(record.vat ?? record.vatAmount ?? 0);
  const total = Number(record.totalAmount ?? 0);
  if (subtotal <= 0 || vat <= 0) return false;
  const expected17 = Math.round(subtotal * 0.17 * 100) / 100;
  const expected18 = Math.round(subtotal * 0.18 * 100) / 100;
  const isKnownRate = Math.abs(vat - expected17) < 1 || Math.abs(vat - expected18) < 1;
  if (!isKnownRate) return true;
  if (total > 0) {
    const expectedTotal = subtotal + vat;
    if (Math.abs(total - expectedTotal) > 1) return true;
  }
  return false;
}

function parseRecordDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof (value as { toDate?: unknown })?.toDate === 'function') {
    const date = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function deriveVatPeriod(value: unknown): string | null {
  const date = parseRecordDate(value);
  return date ? getBimonthlyPeriod(date) : null;
}

function hasLegacyMonthlyVatPeriod(value: unknown): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value);
}

function isLiveRecord(record: Record<string, unknown>): boolean {
  return record.isDeleted !== true && !record.deletedAt;
}

export async function runDataMaintenanceAudit(userId: string): Promise<AuditResult> {
  // Use Firestore admin SDK for field-projection queries instead of
  // loading full documents via listInvoicesFirebase (which had a 10K cap).
  const firestore = getFirebaseAdminFirestore();
  let invoices: Record<string, unknown>[];
  let expenses: Record<string, unknown>[];

  if (firestore) {
    const u = firestore.collection('users').doc(userId);
    // Only fetch fields needed for the audit checks — avoids loading heavy
    // fields like contentRaw, embedding, extractionMeta, etc.
    const INVOICE_FIELDS = ['fileChecksum', 'taxSessionId', 'vatPeriod', 'reportingPeriod', 'senderTaxId', 'senderName', 'date', 'mobileExternalId', 'totalAmount', 'vat', 'isDeleted', 'deletedAt'] as const;
    const EXPENSE_FIELDS = ['fileChecksum', 'taxSessionId', 'vatPeriod', 'reportingPeriod', 'supplierTaxId', 'description', 'date', 'mobileExternalId', 'totalAmount', 'vat', 'isDeleted', 'deletedAt'] as const;
    const [invSnap, expSnap] = await Promise.all([
      u.collection('invoices').select(...INVOICE_FIELDS).get(),
      u.collection('expenses').select(...EXPENSE_FIELDS).get(),
    ]);
    invoices = invSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    expenses = expSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } else {
    invoices = [];
    expenses = [];
    const pageSize = 500;
    let page = 1;
    for (;;) {
      const result = await listInvoicesFirebase(userId, { period: null, page, limit: pageSize });
      invoices.push(...(result.invoices as Record<string, unknown>[]));
      if (invoices.length >= result.total || result.invoices.length < pageSize) break;
      page += 1;
    }
    page = 1;
    for (;;) {
      const result = await listExpensesFirebase(userId, { period: null, page, limit: pageSize });
      expenses.push(...(result.expenses as Record<string, unknown>[]));
      if (expenses.length >= result.total || result.expenses.length < pageSize) break;
      page += 1;
    }
  }
  const issues: AuditIssue[] = [];

  // Build checksum map for duplicate detection
  const checksumMap = new Map<string, { id: string; type: 'invoice' | 'expense' }[]>();
  for (const inv of invoices) {
    if (!isLiveRecord(inv)) continue;
    if (inv.fileChecksum) {
      const key = String(inv.fileChecksum);
      if (!checksumMap.has(key)) checksumMap.set(key, []);
      checksumMap.get(key)!.push({ id: String(inv.id), type: 'invoice' });
    }
  }
  for (const exp of expenses) {
    if (!isLiveRecord(exp)) continue;
    if (exp.fileChecksum) {
      const key = String(exp.fileChecksum);
      if (!checksumMap.has(key)) checksumMap.set(key, []);
      checksumMap.get(key)!.push({ id: String(exp.id), type: 'expense' });
    }
  }

  // Emit issues for each cluster > 1
  for (const [checksum, cluster] of checksumMap) {
    if (cluster.length > 1) {
      for (const item of cluster.slice(1)) {
        issues.push({
          issueType: 'duplicate_cluster',
          severity: 'critical',
          recordId: item.id,
          recordType: item.type,
          suggestedAction: `Possible duplicate of ${cluster[0].id} (same file checksum ${checksum.slice(0, 8)})`,
          safeAutoFixAvailable: false,
          requiresConfirmation: true,
          meta: { checksum, primaryId: cluster[0].id },
        });
      }
    }
  }

  for (const inv of invoices) {
    const id = String(inv.id);
    if (inv.isDeleted === true && !inv.deletedAt) issues.push({ issueType: 'deleted_missing_deleted_at', severity: 'warning', recordId: id, recordType: 'invoice', suggestedAction: 'Add deletedAt tombstone timestamp so mobile sync can converge', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (!isLiveRecord(inv)) continue;
    if (inv.isDeleted === undefined || inv.isDeleted === null) issues.push({ issueType: 'missing_is_deleted', severity: 'warning', recordId: id, recordType: 'invoice', suggestedAction: 'Set isDeleted=false for live legacy record so native queries include it', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (!inv.taxSessionId) issues.push({ issueType: 'missing_tax_session', severity: 'warning', recordId: id, recordType: 'invoice', suggestedAction: 'Assign to an open tax session', safeAutoFixAvailable: false, requiresConfirmation: true });
    if (!inv.vatPeriod) issues.push({ issueType: 'missing_vat_period', severity: 'info', recordId: id, recordType: 'invoice', suggestedAction: 'Derive vatPeriod from date field', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (hasLegacyMonthlyVatPeriod(inv.vatPeriod)) issues.push({ issueType: 'legacy_vat_period_format', severity: 'warning', recordId: id, recordType: 'invoice', suggestedAction: 'Convert monthly vatPeriod to supported bimonthly period key', safeAutoFixAvailable: true, requiresConfirmation: false, meta: { currentVatPeriod: inv.vatPeriod } });
    if (!inv.reportingPeriod) issues.push({ issueType: 'missing_reporting_period', severity: 'info', recordId: id, recordType: 'invoice', suggestedAction: 'Set reportingPeriod=bimonthly for Israeli VAT default', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (!inv.senderTaxId && !inv.senderName) issues.push({ issueType: 'missing_tax_id', severity: 'warning', recordId: id, recordType: 'invoice', suggestedAction: 'Add supplier tax ID', safeAutoFixAvailable: false, requiresConfirmation: true });
    if (!inv.date) issues.push({ issueType: 'missing_date', severity: 'critical', recordId: id, recordType: 'invoice', suggestedAction: 'Set document date', safeAutoFixAvailable: false, requiresConfirmation: true });
    if (inv.mobileExternalId && !inv.fileChecksum) issues.push({ issueType: 'checksum_without_source_id', severity: 'info', recordId: id, recordType: 'invoice', suggestedAction: 'Re-upload original file to compute checksum', safeAutoFixAvailable: false, requiresConfirmation: false });
    if (isVatMismatch(inv)) issues.push({ issueType: 'impossible_vat', severity: 'critical', recordId: id, recordType: 'invoice', suggestedAction: 'Verify VAT amount — does not match 17%/18% of subtotal', safeAutoFixAvailable: false, requiresConfirmation: true, meta: { subtotal: inv.amount, vat: inv.vat } });
  }

  for (const exp of expenses) {
    const id = String(exp.id);
    if (exp.isDeleted === true && !exp.deletedAt) issues.push({ issueType: 'deleted_missing_deleted_at', severity: 'warning', recordId: id, recordType: 'expense', suggestedAction: 'Add deletedAt tombstone timestamp so mobile sync can converge', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (!isLiveRecord(exp)) continue;
    if (exp.isDeleted === undefined || exp.isDeleted === null) issues.push({ issueType: 'missing_is_deleted', severity: 'warning', recordId: id, recordType: 'expense', suggestedAction: 'Set isDeleted=false for live legacy record so native queries include it', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (!exp.taxSessionId) issues.push({ issueType: 'missing_tax_session', severity: 'warning', recordId: id, recordType: 'expense', suggestedAction: 'Assign to an open tax session', safeAutoFixAvailable: false, requiresConfirmation: true });
    if (!exp.vatPeriod) issues.push({ issueType: 'missing_vat_period', severity: 'info', recordId: id, recordType: 'expense', suggestedAction: 'Derive vatPeriod from date field', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (hasLegacyMonthlyVatPeriod(exp.vatPeriod)) issues.push({ issueType: 'legacy_vat_period_format', severity: 'warning', recordId: id, recordType: 'expense', suggestedAction: 'Convert monthly vatPeriod to supported bimonthly period key', safeAutoFixAvailable: true, requiresConfirmation: false, meta: { currentVatPeriod: exp.vatPeriod } });
    if (!exp.reportingPeriod) issues.push({ issueType: 'missing_reporting_period', severity: 'info', recordId: id, recordType: 'expense', suggestedAction: 'Set reportingPeriod=bimonthly for Israeli VAT default', safeAutoFixAvailable: true, requiresConfirmation: false });
    if (!exp.supplierTaxId && !exp.description) issues.push({ issueType: 'missing_tax_id', severity: 'warning', recordId: id, recordType: 'expense', suggestedAction: 'Add supplier tax ID', safeAutoFixAvailable: false, requiresConfirmation: true });
    if (!exp.date) issues.push({ issueType: 'missing_date', severity: 'critical', recordId: id, recordType: 'expense', suggestedAction: 'Set document date', safeAutoFixAvailable: false, requiresConfirmation: true });
    if (isVatMismatch(exp)) issues.push({ issueType: 'impossible_vat', severity: 'critical', recordId: id, recordType: 'expense', suggestedAction: 'Verify VAT amount', safeAutoFixAvailable: false, requiresConfirmation: true, meta: { subtotal: exp.amount, vat: exp.vat } });
  }

  return {
    ok: true,
    counts: {
      invoicesScanned: invoices.length,
      expensesScanned: expenses.length,
      issues: issues.length,
    },
    issues,
  };
}

// Apply safe auto-fixes from audit results (vatPeriod derivation only).
export async function applyDataMaintenanceFixes(
  userId: string,
  issueIds: string[],
  confirmedIssues: AuditIssue[],
): Promise<{ applied: number; skipped: number }> {
  const db = getFirebaseAdminFirestore();
  if (!db) return { applied: 0, skipped: confirmedIssues.length };

  let applied = 0;
  let skipped = 0;
  const u = db.collection('users').doc(userId);
  let batch = db.batch();
  let batchWrites = 0;

  const commitIfNeeded = async () => {
    if (batchWrites === 0) return;
    await batch.commit();
    batch = db.batch();
    batchWrites = 0;
  };

  for (const issue of confirmedIssues) {
    if (!issue.safeAutoFixAvailable) { skipped++; continue; }

    const collectionName = issue.recordType === 'invoice' ? 'invoices' : 'expenses';
    const ref = u.collection(collectionName).doc(issue.recordId);
    const snap = await ref.get();
    if (!snap.exists) { skipped++; continue; }
    const data = snap.data()!;
    const now = new Date();
    const nowIso = now.toISOString();
    const patch: Record<string, unknown> = {
      updatedAt: now,
      'fixMeta.repairType': issue.issueType,
      'fixMeta.source': 'data_maintenance_apply',
      'fixMeta.appliedAt': nowIso,
      'fixMeta.appliedBy': 'system',
      'fixMeta.deterministic': true,
    };

    if (issue.issueType === 'missing_vat_period' || issue.issueType === 'legacy_vat_period_format') {
      const period = deriveVatPeriod(data.date);
      if (!period) { skipped++; continue; }
      patch.vatPeriod = period;
      if (!data.reportingPeriod) patch.reportingPeriod = 'bimonthly';
    } else if (issue.issueType === 'missing_is_deleted') {
      if (isSoftDeletedRecord(data)) { skipped++; continue; }
      patch.isDeleted = false;
      patch.deletedAt = null;
    } else if (issue.issueType === 'missing_reporting_period') {
      patch.reportingPeriod = 'bimonthly';
    } else if (issue.issueType === 'deleted_missing_deleted_at') {
      if (data.isDeleted !== true || data.deletedAt) { skipped++; continue; }
      patch.deletedAt = now;
    } else {
      skipped++;
      continue;
    }

    batch.update(ref, patch);
    batchWrites++;
    applied++;
    if (batchWrites >= 400) await commitIfNeeded();
  }

  await commitIfNeeded();
  return { applied, skipped };
}
