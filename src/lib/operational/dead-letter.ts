import { db } from '@/lib/firebase/shared';

export type DeadLetterEvent = {
  queueName: string;
  errorCategory: string;
  errorMessage: string;
  payload: any;
  retryCount: number;
  userId?: string;
  failedAt: string;
};

export class DeadLetterQueue {
  static async push(event: Omit<DeadLetterEvent, 'failedAt'>) {
    const firestore = db();
    if (!firestore) return;

    try {
      const collectionRef = firestore.collection('dlq_events');
      await collectionRef.add({
        ...event,
        failedAt: new Date().toISOString()
      });
    } catch (e) {
      console.error('Failed to push to DLQ:', e);
    }
  }
}
