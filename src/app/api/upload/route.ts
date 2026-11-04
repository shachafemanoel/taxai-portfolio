import { after } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { ok, fail } from '@/lib/api/respond';
import { createUploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import { InvoiceProcessingError, UploadValidationError } from '@/lib/invoice-processing/errors';
import { sanitizeForLogging } from '@/lib/invoice-processing/redaction';
import { createServerTimer } from '@/lib/performance/server-timing';
import type { UploadRequest, UploadUiKind } from '@/lib/invoice-processing/types';
import { DocumentUploadService } from '@/lib/services/document-upload-service';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { withMobileCompat } from '@/lib/services/mobile-response-adapter';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';

function parseOptionalPositiveNumber(value: FormDataEntryValue | null): number | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const parsed = Number.parseFloat(raw.replace(/,/g, '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new UploadValidationError('Manual total amount must be a positive number');
  }
  return parsed;
}

function parseUploadType(value: FormDataEntryValue | null): UploadUiKind {
  const raw = String(value || 'auto');
  if (raw === 'invoice' || raw === 'expense' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

function buildUploadRequest(formData: FormData, user: Awaited<ReturnType<typeof getSessionUserOrNull>>, taxSessionId: string): UploadRequest {
  if (!user?.id) {
    throw new UploadValidationError('Unauthorized');
  }

  const fileEntry = formData.get('file');
  const file = fileEntry instanceof File ? fileEntry : undefined;
  const scanJobId = String(formData.get('scanJobId') || '').trim() || undefined;

  if (!file && !scanJobId) {
    throw new UploadValidationError('A file or scanJobId is required');
  }

  return {
    type: parseUploadType(formData.get('type')),
    file,
    scanJobId,
    taxSessionId,
    overrides: {
      forceSave: formData.get('forceSave') === 'true',
      manualTotalAmount: parseOptionalPositiveNumber(formData.get('manualTotalAmount')),
      manualInvoiceNumber: String(formData.get('manualInvoiceNumber') || '').trim() || null,
      invoiceNumberSkipped: formData.get('invoiceNumberSkipped') === 'true',
    },
    context: {
      userId: user.id,
      userName: user.name,
      accessToken: user.accessToken,
    },
  };
}

export async function POST(req: Request) {
  const timer = createServerTimer('POST /api/upload');
  try {
    const user = await timer.time('auth', () => getSessionUserOrNull(req));
    if (!user?.id) {
      return timer.apply(fail('UNAUTHORIZED', 'Unauthorized', 401));
    }

    const formData = await timer.time('parse_form_data', () => req.formData());
    const quickPipeline = formData.get('quickPipeline') === 'true';
    const fileEntry = formData.get('file');

    if (quickPipeline && fileEntry instanceof File) {
      const uploadService = new DocumentUploadService();
      const result = await timer.time('process_document_pipeline', () =>
        uploadService.handleUpload({
          file: fileEntry,
          userId: user.id,
          accessToken: user.accessToken,
          userName: user.name,
        }),
      );

      if (result.duplicate) {
        return timer.apply(
          ok(
            withMobileCompat(
              {
                kind: 'duplicate',
                duplicate: true,
                scanJobId: result.jobId,
                linkedRecordId: result.linkedRecordId,
                linkedRecordType: result.linkedRecordType,
              },
              {
                ok: true,
                status: 'ok',
                jobId: result.jobId,
                duplicate: true,
              },
            ),
          ),
        );
      }

      const quickResult = (result.result ?? {}) as Record<string, unknown>;
      const scanJobId =
        'scanJobId' in quickResult ? String(quickResult.scanJobId ?? '') : undefined;

      return timer.apply(
        ok(
          withMobileCompat(
            { kind: String(quickResult.status ?? 'processed'), ...quickResult },
            {
              ok: true,
              status: 'ok',
              jobId: scanJobId,
              duplicate: false,
            },
          ),
        ),
      );
    }

    const providedTaxSessionId = String(formData.get('taxSessionId') || '').trim() || undefined;
    const session = await timer.time('ensure_session', () => 
      ensureOpenTaxSessionForContext(
        { userId: user.id, business: { businessId: user.id, country: 'IL' } },
        { taxSessionId: providedTaxSessionId }
      )
    );

    const uploadRequest = buildUploadRequest(formData, user, session.id);
    const orchestrator = createUploadScanOrchestrator({
      scheduleBackground: (fn) => {
        after(() => fn());
      },
    });
    const result = await timer.time('start_scan_job', () => orchestrator.start(uploadRequest));

    // `kind` mirrors the union's `status` discriminator so clients can switch on
    // a stable field inside the envelope's `data`.
    return timer.apply(
      ok(
        withMobileCompat(
          { kind: (result as { status: string }).status, ...(result as Record<string, unknown>) },
          { ok: true, status: 'ok' },
        ),
      ),
    );
  } catch (error) {
    if (error instanceof InvoiceProcessingError) {
      return timer.apply(fail('processing_error', error.publicMessage, error.statusCode));
    }

    const clientError = toClientErrorPayload(error, 'Upload and processing failed');
    logInternalError('POST /api/upload', sanitizeForLogging(
      error instanceof Error ? { name: error.name, message: error.message } : { error },
    ));

    return fail(
      clientError.retryable ? 'transient_failure' : 'upload_failed',
      clientError.message,
      clientError.status,
    );
  }
}
