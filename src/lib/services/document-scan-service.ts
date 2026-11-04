import { processDocument, type ProcessDocumentInput } from '@/lib/services/invoice-pipeline';
import { ServiceError } from '@/lib/services/error-service';

export class DocumentScanService {
  async scan(input: ProcessDocumentInput) {
    try {
      return await processDocument(input);
    } catch (error) {
      throw new ServiceError({
        code: 'INTERNAL_ERROR',
        message: 'Failed to scan document',
        status: 500,
        retryable: true,
        cause: error,
      });
    }
  }
}
