/**
 * Recovery sweep for ScanJobs abandoned by the fire-and-forget upload pipeline.
 *
 * `POST /api/upload` persists a ScanJob at status `uploaded` synchronously,
 * then defers the actual extraction/normalization/validation/persistence to
 * `scheduleBackground` (Next.js `after()`). If the serverless instance is
 * recycled before `after()` runs, or the background task throws and even the
 * failure-state write fails, the job is left stuck at `uploaded`/`processing`/
 * `transient_failure` forever with no invoice/expense record ever produced.
 *
 * Used by /api/cron/reprocess-stuck-scans.
 */

import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { createUploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import type { ScanJobStatus } from '@/lib/invoice-processing/types';
import { logInvoiceProcessing } from '@/lib/invoice-processing/logger';

export const STUCK_SCAN_STATUSES: ScanJobStatus[] = [
  'uploaded',
  'queued',
  'processing',
  'transient_failure',
];

export interface ScanRecoveryOutcome {
  scanJobId: string;
  status: 'reprocessed' | 'skipped_no_file' | 'failed';
  error?: string;
}

/**
 * Reprocesses scan jobs for a single user that are older than `olderThanMs`
 * and stuck in a non-terminal status. Runs synchronously (the caller — a
 * cron handler — already provides the background execution context), so
 * failures here surface as terminal `failed`/`transient_failure` states
 * instead of being silently dropped again.
 */
export async function recoverStuckScanJobsForUser(
  userId: string,
  options?: { olderThanMs?: number; limit?: number },
): Promise<ScanRecoveryOutcome[]> {
  const olderThanMs = options?.olderThanMs ?? 15 * 60 * 1000;
  const limit = options?.limit ?? 25;
  const cutoff = new Date(Date.now() - olderThanMs);

  const repo = new ScanJobRepository();
  const stuckJobs = await repo.listStuckJobs(userId, STUCK_SCAN_STATUSES, cutoff, limit);
  if (stuckJobs.length === 0) return [];

  const orchestrator = createUploadScanOrchestrator({
    // The cron handler is already the "background" context, so run inline.
    scheduleBackground: (fn) => fn(),
  });

  const outcomes: ScanRecoveryOutcome[] = [];
  for (const job of stuckJobs) {
    try {
      const result = await orchestrator.rerunExisting({
        scanJobId: job.id,
        context: { userId },
      });
      const status = (result as { status?: string }).status;
      outcomes.push({
        scanJobId: job.id,
        status: status === 'failed' ? 'failed' : 'reprocessed',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      const skippedNoFile = message.includes('Original file is unavailable');
      logInvoiceProcessing('warn', 'stuck_scan_recovery_failed', {
        userId,
        scanJobId: job.id,
        error: message,
      });
      outcomes.push({
        scanJobId: job.id,
        status: skippedNoFile ? 'skipped_no_file' : 'failed',
        error: message,
      });
    }
  }

  return outcomes;
}
