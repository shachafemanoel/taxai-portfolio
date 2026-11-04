import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase/shared';
import { isAuthorizedCronRequest } from '@/lib/api/cron-auth';

export const maxDuration = 300; 

// Runs daily to find older AI-derived documents that have not been manually approved 
// and drops their confidence, occasionally pushing them back to the review queue.
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret) {
    return new NextResponse('CRON_SECRET is not configured', { status: 503 });
  }
  if (!isAuthorizedCronRequest(request, cronSecret)) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const firestore = db();
  if (!firestore) return NextResponse.json({ success: false, error: 'No firestore instance' });

  try {
    let decayedCount = 0;
    
    // In a real multi-tenant scenario, we might iterate users.
    // For this demonstration cron, we query expenses directly using collectionGroup or user iteration.
    const usersSnap = await firestore.collection('users').get();
    
    for (const userDoc of usersSnap.docs) {
      const expensesRef = userDoc.ref.collection('expenses');
      
      // Look for expenses where aiStatus == 'PROCESSED' and confidence < 1
      // For simplicity, we just look at recent expenses that are processed
      const recentExpenses = await expensesRef
        .where('aiStatus', '==', 'PROCESSED')
        .limit(100)
        .get();

      for (const expenseDoc of recentExpenses.docs) {
        const data = expenseDoc.data();
        
        // Let's assume we store derivedByAI flag
        if (data.derivedByAI && data.confidence && data.confidence > 0) {
          const derivedAt = new Date(data.derivedAt || data.createdAt || Date.now());
          const daysOld = Math.floor((Date.now() - derivedAt.getTime()) / (1000 * 60 * 60 * 24));
          
          if (daysOld > 30) {
            // Decay confidence by 10% per month
            const newConfidence = Math.max(0, data.confidence - 0.1);
            
            const updates: any = { confidence: newConfidence };
            
            // If it falls below 0.6, push it back to review
            if (newConfidence < 0.6) {
              updates.aiStatus = 'FLAGGED';
              updates.requiresRevalidation = true;
            }

            await expenseDoc.ref.update(updates);
            decayedCount++;
          }
        }
      }
    }

    return NextResponse.json({ success: true, decayedCount });
  } catch (error) {
    console.error('Failed in confidence decay cron:', error);
    return NextResponse.json({ success: false, error: 'Internal Error' }, { status: 500 });
  }
}
