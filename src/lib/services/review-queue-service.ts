import { listReviewQueue } from '@/lib/product/state';
import { performReviewAction, type ReviewActionBody } from '@/lib/review-queue/review-actions';

export class ReviewQueueService {
  async list(userId: string) {
    return listReviewQueue(userId);
  }

  async approve(userId: string, itemId: string) {
    return performReviewAction({ userId, itemId, body: { action: 'approve' } });
  }

  async reject(userId: string, itemId: string) {
    return performReviewAction({ userId, itemId, body: { action: 'mark_duplicate' } });
  }

  async patch(userId: string, itemId: string, body: Omit<ReviewActionBody, 'action'>) {
    return performReviewAction({ userId, itemId, body: { ...body, action: 'update_fields' } });
  }
}
