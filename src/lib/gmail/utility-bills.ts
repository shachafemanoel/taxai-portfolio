import { GMAIL_SCANNABLE_ATTACHMENT_QUERY } from './search-queries';

/**
 * Common Israeli utility and recurring service keywords for proactive collection.
 */
export const ISRAELI_UTILITY_QUERIES = [
  { name: 'חשמל', query: '"חשבון חשמל" OR "חברת החשמל"' },
  { name: 'מים', query: '"חשבון מים" OR "תאגיד המים"' },
  { name: 'ארנונה', query: '"ארנונה" OR "חשבון ארנונה"' },
  { name: 'גז', query: '"חשבון גז" OR "פזגז" OR "אמישראגז" OR "סופרגז"' },
  { name: 'תקשורת', query: '"בזק" OR "בזק בינלאומי" OR "הוט" OR "סלקום" OR "פרטנר" OR "פלאפון"' },
];

export function buildUtilityBillDiscoveryQueries(dateFilter: string, inboxScope: string): string[] {
  return ISRAELI_UTILITY_QUERIES.map(
    (u) =>
      `${dateFilter} (${u.query}) has:attachment ${GMAIL_SCANNABLE_ATTACHMENT_QUERY}${inboxScope}`
  );
}
