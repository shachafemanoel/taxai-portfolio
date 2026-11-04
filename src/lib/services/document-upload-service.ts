import { UploadService } from '@/lib/invoice-processing/upload-service';
import { IdempotencyService } from '@/lib/services/idempotency-service';
import { DocumentScanService } from '@/lib/services/document-scan-service';

export class DocumentUploadService {
  constructor(
    private readonly uploadService = new UploadService(),
    private readonly idempotency = new IdempotencyService(),
    private readonly scanner = new DocumentScanService(),
  ) {}

  async handleUpload(params: {
    userId: string;
    file: File;
    accessToken?: string;
    userName?: string | null;
  }) {
    const prepared = await this.uploadService.validateAndPrepare(params.file);
    const duplicate = await this.idempotency.findDuplicateUploadByChecksum(params.userId, prepared.checksum);

    if (duplicate.duplicate) {
      return {
        duplicate: true,
        jobId: duplicate.scanJobId,
        linkedRecordId: duplicate.linkedRecordId,
        linkedRecordType: duplicate.linkedRecordType,
      };
    }

    const result = await this.scanner.scan({
      source: 'upload',
      file: params.file,
      userId: params.userId,
      accessToken: params.accessToken,
      userName: params.userName,
    });

    return {
      duplicate: false,
      result,
    };
  }
}
