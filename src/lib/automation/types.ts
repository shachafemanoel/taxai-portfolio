/**
 * Automation domain types: per-user automation preferences and automation
 * run records (idempotent cron executions).
 *
 * Firestore layout:
 *  - users/{uid}/meta/automationPreferences   (single doc)
 *  - users/{uid}/automationRuns/{runId}       (subcollection)
 */

export interface AutomationPreferences {
  /** Master switch for automatic Gmail import. Opt-in — defaults to false. */
  gmail_auto_import_enabled: boolean;
  gmail_scan_frequency: 'daily' | 'twice_daily' | 'weekly';
  /** Sender emails to restrict the scan to. Empty = all known senders. */
  gmail_sender_allowlist: string[];
  /** Gmail incremental sync watermark (history.list). */
  gmail_last_history_id: string | null;
  /** Fallback watermark: internalDate (ms epoch) of the newest scanned message. */
  gmail_last_scanned_internal_date: number | null;
  /** Automatically draft the VAT report when a period ends. */
  auto_draft_vat_report: boolean;
  notify_email: boolean;
  updated_at: string;
}

export const DEFAULT_AUTOMATION_PREFERENCES: AutomationPreferences = {
  gmail_auto_import_enabled: false,
  gmail_scan_frequency: 'daily',
  gmail_sender_allowlist: [],
  gmail_last_history_id: null,
  gmail_last_scanned_internal_date: null,
  auto_draft_vat_report: true,
  notify_email: true,
  updated_at: new Date(0).toISOString(),
};

/** Fields a client may PATCH; watermarks are server-managed. */
export const EDITABLE_AUTOMATION_PREFERENCE_FIELDS = [
  'gmail_auto_import_enabled',
  'gmail_scan_frequency',
  'gmail_sender_allowlist',
  'auto_draft_vat_report',
  'notify_email',
] as const;

export type AutomationRunType = 'gmail_import' | 'vat_draft' | 'auto_resolve';
export type AutomationRunStatus = 'running' | 'succeeded' | 'failed' | 'skipped';
export type AutomationRunTrigger = 'cron' | 'manual';

export interface AutomationRunStats {
  documents_found: number;
  documents_imported: number;
  documents_skipped: number;
  errors: number;
}

export const EMPTY_RUN_STATS: AutomationRunStats = {
  documents_found: 0,
  documents_imported: 0,
  documents_skipped: 0,
  errors: 0,
};

export interface AutomationRun {
  id: string;
  type: AutomationRunType;
  status: AutomationRunStatus;
  trigger: AutomationRunTrigger;
  /** e.g. `gmail_import:{uid}:{yyyy-mm-dd}:{am|pm}` or `vat_draft:{uid}:{period}` */
  idempotency_key: string;
  started_at: string;
  finished_at: string | null;
  stats: AutomationRunStats;
  error_message: string | null;
}
