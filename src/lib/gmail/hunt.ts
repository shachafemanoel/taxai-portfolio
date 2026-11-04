import { db } from '@/lib/firebase/shared';
import { evaluateMissingDocumentAlerts, ExpectedDocumentRule } from '@/lib/expected-documents';
import { getReportingWindowMeta, getDateRangeForReportingWindow } from '@/lib/reporting/windows';
import { listInvoicesFirebase, listExpensesFirebase } from '@/lib/firebase/app-data';
import { importInvoicesFromGmail } from '@/lib/gmail/import';
import { resolveGoogleAccessForUser } from '@/lib/google/workspace';
import { buildSearchQueryForRule } from '@/lib/gmail/search-queries';
import { SenderReputationEngine } from '@/lib/gmail/reputation';
import { DeadLetterQueue } from '@/lib/operational/dead-letter';
import { getGmailClient, listMessages } from '@/lib/gmail/client';

const MAX_AUTO_IMPORTS_PER_RUN = 10;
const SPAM_TRUST_THRESHOLD = 0.2;

export async function processGmailDocumentHunt() {
  const firestore = db();
  if (!firestore) return { success: false, error: 'No firestore instance' };

  let processedUsers = 0;
  let importedCount = 0;

  try {
    const usersSnap = await firestore.collection('users').get();
    
    for (const userDoc of usersSnap.docs) {
      if (importedCount >= MAX_AUTO_IMPORTS_PER_RUN) break; // Global quota per run

      const userId = userDoc.id;
      const settingsSnap = await userDoc.ref.collection('settings').doc('config').get();
      if (!settingsSnap.exists) continue;
      
      const settings = settingsSnap.data() as Record<string, any>;
      const rules: ExpectedDocumentRule[] = settings.expectedDocumentRules || [];
      const activeRules = rules.filter(r => r.status === 'active');
      
      if (activeRules.length === 0) continue;

      const reportingPeriod = settings.reportingPeriod || 'bimonthly';
      const reportingWindowMeta = getReportingWindowMeta(null, reportingPeriod);
      
      const periodParam = reportingWindowMeta.normalizedPeriod;
      const [invoicesSnap, expensesSnap] = await Promise.all([
        listInvoicesFirebase(userId, { period: periodParam, limit: 1000, page: 1 }),
        listExpensesFirebase(userId, { period: periodParam, limit: 1000, page: 1 })
      ]);
      
      const invoices = invoicesSnap.invoices.map(i => ({
        date: i.date, senderName: i.senderName, senderEmail: i.senderEmail, category: i.category 
      }));
      const expenses = expensesSnap.expenses.map(e => ({
        date: e.date, description: e.description, senderEmail: e.senderEmail, category: e.category 
      }));

      const alerts = evaluateMissingDocumentAlerts({
        reportingWindow: reportingWindowMeta,
        rules: activeRules,
        invoices,
        expenses
      });
      
      if (alerts.length === 0) continue;
      
      processedUsers++;

      const tokens = await resolveGoogleAccessForUser(userId);
      if (!tokens?.accessToken) continue;
      
      const gmail = getGmailClient(tokens.accessToken);

      for (const alert of alerts) {
        if (importedCount >= MAX_AUTO_IMPORTS_PER_RUN) break;

        const rule = activeRules.find(r => r.id === alert.ruleId);
        if (!rule) continue;

        // Verify sender reputation before attempting search
        if (rule.matchers?.senderEmails && rule.matchers.senderEmails.length > 0) {
          let blocked = false;
          for (const email of rule.matchers.senderEmails) {
            const rep = await SenderReputationEngine.getReputation(userId, email);
            if (rep.trustScore < SPAM_TRUST_THRESHOLD) {
              blocked = true;
              break;
            }
          }
          if (blocked) continue; // Skip hunting from spammy senders
        }

        const { start, endExclusive } = getDateRangeForReportingWindow(alert.windowKey);
        
        const query = buildSearchQueryForRule(rule, start, endExclusive);
        if (!query) continue;

        const messages = await listMessages(gmail, query, 5);
        
        for (const msg of messages) {
          const msgId = msg.id;
          try {
            await importInvoicesFromGmail(tokens.accessToken, userId, start, endExclusive, undefined, [msgId]);
            importedCount++;
            
            // Record success for any known senders in rule
            if (rule.matchers?.senderEmails) {
               for (const email of rule.matchers.senderEmails) {
                 await SenderReputationEngine.recordImport(userId, email, true);
               }
            }
          } catch (error) {
            console.error(`Failed to import hunted document msgId=${msgId} for user ${userId}`, error);
            await DeadLetterQueue.push({
              queueName: 'gmail_hunt_imports',
              errorCategory: 'IMPORT_FAILED',
              errorMessage: error instanceof Error ? error.message : String(error),
              payload: { userId, msgId, ruleId: rule.id },
              retryCount: 0,
              userId
            });

            // Record failure for reputation
            if (rule.matchers?.senderEmails) {
               for (const email of rule.matchers.senderEmails) {
                 await SenderReputationEngine.recordImport(userId, email, false);
               }
            }
          }
        }
      }
    }

    return {
      success: true,
      processedUsers,
      importedCount
    };
  } catch (error) {
    console.error('Failed in processGmailDocumentHunt:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
