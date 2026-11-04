import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { assertTaxSessionAccess } from '@/lib/session/tax-session-service';
import { getSessionImportStatus } from '@/lib/session/session-data-service';
import { cacheResponse, errorResponse, successResponse } from '@/lib/middleware/mobile-response';

// Map pipelineMeta.documentStatus to the UI feed status
function mapDocumentStatusToUi(docStatus: string | null | undefined, jobStatus: string): string {
  if (jobStatus === 'needs_review' || docStatus === 'NEEDS_MANUAL_REVIEW') return 'needs_review';
  if (jobStatus === 'rejected' || docStatus === 'FAILED_FINAL') return 'failed';
  if (jobStatus === 'processed' || docStatus === 'COMPLETED') return 'completed';

  switch (docStatus) {
    case 'RECEIVED':
      return 'upload_received';
    case 'DRIVE_PENDING':
    case 'STORED':
      return 'queued';
    case 'TEXT_EXTRACTION':
    case 'EXTRACTION_PENDING':
      return 'ocr_running';
    case 'SUMMARIZING':
    case 'SEMANTIC_VERIFY':
    case 'OPENAI_FALLBACK_PENDING':
    case 'OPENAI_VERIFIED':
      return 'classifying';
    case 'ACCOUNTING_PENDING':
      return 'saving';
    default:
      // Fallback based on job status if pipelineMeta is missing
      if (jobStatus === 'uploaded') return 'queued';
      if (jobStatus === 'processing') return 'ocr_running';
      if (jobStatus === 'failed' || jobStatus === 'transient_failure') return 'failed';
      return 'queued';
  }
}

/**
 * GET /api/sessions/[id]/agent-runs
 * Document processing feed backed by recent ScanJobs (last 24 h).
 * Short cache — iOS polls this while documents are being processed.
 */
export const GET = withTaxContext(async (context, req) => {
  try {
    const id = new URL(req.url).pathname.split('/')[3];
    if (!id) return errorResponse('INVALID_REQUEST', 'Session ID is required', undefined, 400);

    await assertTaxSessionAccess({ context, taxSessionId: id });

    const importStatus = await getSessionImportStatus(context.userId, id);

    const yesterday = Date.now() - 24 * 60 * 60 * 1000;
    const agentRuns = importStatus.recentScanJobs
      .filter((job) => new Date(job.createdAt).getTime() > yesterday)
      .map((job) => {
        const docStatus =
          typeof job.pipelineMeta === 'object' && job.pipelineMeta
            ? String((job.pipelineMeta as Record<string, unknown>).documentStatus ?? '')
            : null;
        return {
          id: job.id,
          fileName: job.originalFileName ?? 'מסמך סרוק',
          status: mapDocumentStatusToUi(docStatus, job.status),
          error: job.errorMessage,
          startedAt: job.startedAt ?? job.createdAt,
          completedAt: job.completedAt,
        };
      });

    return cacheResponse(
      successResponse({ agentRuns, total: agentRuns.length }),
      10, 5, // 10s fresh — actively polled during processing
    );
  } catch (error) {
    return toErrorResponse(error, 'Failed to load session processing feed');
  }
});
