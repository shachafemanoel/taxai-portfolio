import { db } from '@/lib/firebase/shared';

export type SenderReputation = {
  email: string;
  trustScore: number; // 0 to 1
  successfulImports: number;
  failedImports: number;
  spamFlags: number;
  lastImportedAt?: string;
};

export class SenderReputationEngine {
  static async getReputation(userId: string, email: string): Promise<SenderReputation> {
    const firestore = db();
    if (!firestore) return this.defaultReputation(email);

    const ref = firestore.collection(`users/${userId}/sender_reputation`).doc(email);
    const snap = await ref.get();
    
    if (!snap.exists) return this.defaultReputation(email);
    
    return snap.data() as SenderReputation;
  }

  static async recordImport(userId: string, email: string, success: boolean, spamFlag = false) {
    const firestore = db();
    if (!firestore) return;

    const ref = firestore.collection(`users/${userId}/sender_reputation`).doc(email);
    
    await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      let rep = snap.exists ? (snap.data() as SenderReputation) : this.defaultReputation(email);
      
      if (success) {
        rep.successfulImports += 1;
      } else {
        rep.failedImports += 1;
      }

      if (spamFlag) {
        rep.spamFlags += 1;
      }

      // Calculate new trust score
      const total = rep.successfulImports + rep.failedImports + (rep.spamFlags * 5);
      if (total > 0) {
        rep.trustScore = rep.successfulImports / total;
      }

      rep.lastImportedAt = new Date().toISOString();
      tx.set(ref, rep);
    });
  }

  private static defaultReputation(email: string): SenderReputation {
    return {
      email,
      trustScore: 0.5, // Neutral starting score
      successfulImports: 0,
      failedImports: 0,
      spamFlags: 0,
    };
  }
}
