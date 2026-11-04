import { getSessionDocumentCounts, listSessionDocuments, listSessionReviewQueue } from '@/lib/session/session-data-service';
import { getVatSummary } from '@/lib/vat/service';

export class TaxSessionService {
  constructor(
    private readonly vatSummary = getVatSummary,
  ) {}

  async getSessionSummary(userId: string, taxSessionId: string) {
    const [counts, reviewItems] = await Promise.all([
      getSessionDocumentCounts(userId, taxSessionId),
      listSessionReviewQueue(userId, taxSessionId),
    ]);

    return {
      counts,
      reviewCount: reviewItems.length,
    };
  }

  async getSessionDocuments(userId: string, taxSessionId: string, limit?: number, offset?: number) {
    return listSessionDocuments(userId, taxSessionId, { limit, offset });
  }

  async getSessionReview(userId: string, taxSessionId: string) {
    const items = await listSessionReviewQueue(userId, taxSessionId);
    return { items, total: items.length };
  }

  async getSessionVat(userId: string, taxSessionId: string) {
    const vat = await this.vatSummary(userId, null, { taxSessionId });
    return {
      taxSessionId,
      ...vat,
    };
  }
}
