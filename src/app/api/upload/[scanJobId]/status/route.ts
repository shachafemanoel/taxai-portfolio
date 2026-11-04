import { InvoiceProcessingError } from '@/lib/invoice-processing/errors';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { sanitizeForLogging } from '@/lib/invoice-processing/redaction';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { ok, fail } from '@/lib/api/respond';

export async function GET(
  req: Request,
  context: { params: Promise<{ scanJobId: string }> },
) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user?.id) {
      return fail('UNAUTHORIZED', 'Unauthorized', 401);
    }

    const { scanJobId } = await context.params;
    const scanJobs = new ScanJobRepository();
    const job = await scanJobs.getById(user.id, scanJobId);

    if (!job) {
      return fail('not_found', 'Scan job not found', 404);
    }

    return ok({
      scanJobId: job.id,
      status: job.status,
      linkedRecordType: job.linkedRecordType,
      linkedRecordId: job.linkedRecordId,
      error: job.errorMessage,
      sourceFileUrl: job.sourceFileUrl,
      originalFileName: job.originalFileName,
      mimeType: job.mimeType,
      resolvedKind: job.resolvedKind,
      updatedAt: job.updatedAt.toISOString(),
      completedAt: job.completedAt?.toISOString() ?? null,
    });
  } catch (error) {
    if (error instanceof InvoiceProcessingError) {
      return fail('processing_error', error.publicMessage, error.statusCode);
    }

    console.error(
      'GET /api/upload/[scanJobId]/status error:',
      sanitizeForLogging(
        error instanceof Error ? { name: error.name, message: error.message } : { error },
      ),
    );
    return fail('internal_error', 'Failed to read upload status', 500);
  }
}
