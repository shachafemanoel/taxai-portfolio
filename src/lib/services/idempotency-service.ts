import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { hasExpenseByGmailMessageIdFirebase, hasInvoiceByGmailMessageIdFirebase } from '@/lib/firebase/app-data';

export interface UploadDuplicateResult {
  duplicate: boolean;
  scanJobId?: string;
  linkedRecordType?: string | null;
  linkedRecordId?: string | null;
}

export class IdempotencyService {
  private readonly scanJobs = new ScanJobRepository();

  async findDuplicateUploadByChecksum(userId: string, checksum: string): Promise<UploadDuplicateResult> {
    const existing = await this.scanJobs.findReusableByChecksum(userId, checksum);
    if (!existing) {
      return { duplicate: false };
    }

    return {
      duplicate: true,
      scanJobId: existing.id,
      linkedRecordType: existing.linkedRecordType,
      linkedRecordId: existing.linkedRecordId,
    };
  }

  async hasImportedGmailMessage(userId: string, gmailMessageId: string): Promise<boolean> {
    const [inInvoices, inExpenses] = await Promise.all([
      hasInvoiceByGmailMessageIdFirebase(userId, gmailMessageId),
      hasExpenseByGmailMessageIdFirebase(userId, gmailMessageId),
    ]);
    return inInvoices || inExpenses;
  }
}
