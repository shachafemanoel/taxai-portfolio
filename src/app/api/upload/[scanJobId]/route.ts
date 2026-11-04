import { createUploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import { InvoiceProcessingError } from '@/lib/invoice-processing/errors';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { sanitizeForLogging } from '@/lib/invoice-processing/redaction';
import { ok, fail } from '@/lib/api/respond';

export async function GET(
  _req: Request,
  context: { params: Promise<{ scanJobId: string }> },
) {
  try {
    const user = await getSessionUserOrNull(_req);
    if (!user?.id) {
      return fail('UNAUTHORIZED', 'Unauthorized', 401);
    }

    const { scanJobId } = await context.params;
    const orchestrator = createUploadScanOrchestrator();
    const result = await orchestrator.getStatus(
      {
        userId: user.id,
        userName: user.name,
        accessToken: user.accessToken,
      },
      scanJobId,
    );

    return ok({
      kind: (result as { status: string }).status,
      ...(result as Record<string, unknown>),
    });
  } catch (error) {
    if (error instanceof InvoiceProcessingError) {
      return fail('processing_error', error.publicMessage, error.statusCode);
    }

    console.error(
      'GET /api/upload/[scanJobId] error:',
      sanitizeForLogging(
        error instanceof Error ? { name: error.name, message: error.message } : { error },
      ),
    );
    return fail('internal_error', 'Failed to read upload status', 500);
  }
}
