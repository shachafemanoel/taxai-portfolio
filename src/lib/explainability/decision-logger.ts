import { db } from '@/lib/firebase/shared';

export type DecisionExplanation = {
  documentId: string;
  fieldEdited?: string;
  reason: string;
  matchedHistoricalDocuments?: string[];
  confidenceFactors?: string[];
  triggeredRules?: string[];
  searchQueries?: string[];
  createdAt: string;
};

export class DecisionLogger {
  static async logDecision(explanation: Omit<DecisionExplanation, 'createdAt'>): Promise<void> {
    const firestore = db();
    if (!firestore) return;

    try {
      const collectionRef = firestore.collection('explainability_events');
      const docRef = collectionRef.doc();
      
      await docRef.set({
        ...explanation,
        id: docRef.id,
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      console.error('DecisionLogger: Failed to write decision event to Firestore.', error);
    }
  }
}
