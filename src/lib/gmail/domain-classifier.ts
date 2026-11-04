/**
 * Domain-based category and income/expense type hints for Gmail import.
 *
 * Maps well-known sender domains to likely expense categories and preliminary
 * classification signals. Used as a low-confidence hint before AI/regex runs.
 */

/** Sender domain → expense category (Hebrew) */
const DOMAIN_CATEGORY_MAP: Record<string, string> = {
  // Cloud / SaaS / Tech
  'amazon.com': 'תוכנה ושירותי ענן',
  'amazonaws.com': 'תוכנה ושירותי ענן',
  'aws.amazon.com': 'תוכנה ושירותי ענן',
  'google.com': 'תוכנה ושירותי ענן',
  'googlecloud.com': 'תוכנה ושירותי ענן',
  'microsoft.com': 'תוכנה ושירותי ענן',
  'azure.com': 'תוכנה ושירותי ענן',
  'digitalocean.com': 'תוכנה ושירותי ענן',
  'heroku.com': 'תוכנה ושירותי ענן',
  'github.com': 'תוכנה',
  'atlassian.com': 'תוכנה',
  'slack.com': 'תוכנה',
  'zoom.us': 'תוכנה',
  'notion.so': 'תוכנה',
  'figma.com': 'תוכנה',
  'linear.app': 'תוכנה',
  'vercel.com': 'תוכנה ושירותי ענן',
  'netlify.com': 'תוכנה ושירותי ענן',
  'cloudflare.com': 'תוכנה ושירותי ענן',
  'openai.com': 'תוכנה ושירותי ענן',
  'anthropic.com': 'תוכנה ושירותי ענן',
  'hubspot.com': 'שיווק ותקשורת',
  'salesforce.com': 'שיווק ותקשורת',
  'monday.com': 'תוכנה',
  'jira.com': 'תוכנה',
  'dropbox.com': 'תוכנה ושירותי ענן',

  // Communication / Marketing
  'sendgrid.com': 'שיווק ותקשורת',
  'mailchimp.com': 'שיווק ותקשורת',
  'klaviyo.com': 'שיווק ותקשורת',
  'twilio.com': 'תקשורת',

  // Food / Delivery (Israel)
  'wolt.com': 'מסעדות ואוכל',
  '10bis.co.il': 'מסעדות ואוכל',

  // Travel
  'airbnb.com': 'נסיעות ואירוח',
  'booking.com': 'נסיעות ואירוח',
  'elal.co.il': 'נסיעות ואירוח',
  'gotogate.com': 'נסיעות ואירוח',

  // Insurance (Israel)
  'harel.co.il': 'ביטוח',
  'migdal.co.il': 'ביטוח',
  'menora.co.il': 'ביטוח',
  'phoenix.co.il': 'ביטוח',
  'clal.co.il': 'ביטוח',

  // Telecom (Israel)
  'cellcom.co.il': 'תקשורת',
  'partner.co.il': 'תקשורת',
  'hot.net.il': 'תקשורת',
  'bezeq.co.il': 'תקשורת',
  '012.net.il': 'תקשורת',
  'pelephone.co.il': 'תקשורת',
  'rami.co.il': 'תקשורת',
  'yes.co.il': 'תקשורת ופנאי',

  // Utilities (Israel)
  'iec.co.il': 'חשמל',
  'hagihon.co.il': 'מים וארנונה',
  'mey-avivim.co.il': 'מים וארנונה',
  'pazgas.co.il': 'גז',
  'amigas.co.il': 'גז',
  'supergas.co.il': 'גז',
  'city-pay.co.il': 'מים וארנונה',
  'mast.co.il': 'מים וארנונה',

  // Fuel / Transport
  'paz.co.il': 'רכב ודלק',
  'delek.co.il': 'רכב ודלק',
  'ten.co.il': 'רכב ודלק',
  'sonol.co.il': 'רכב ודלק',

  // Financial services
  'paypal.com': 'שירותים פיננסיים',
  'stripe.com': 'שירותים פיננסיים',
  'payoneer.com': 'שירותים פיננסיים',

  // Israeli retail
  'shufersal.co.il': 'קניות ומצרכים',
  'rami-levy.co.il': 'קניות ומצרכים',
  'super-pharm.co.il': 'בריאות ורפואה',
  'ksp.co.il': 'ציוד ומחשבים',
  'bug.co.il': 'ציוד ומחשבים',
  'ivory.co.il': 'ציוד ומחשבים',
};

/** Domains that are almost always expenses (supplier sends receipts to the business owner) */
const EXPENSE_DOMINANT_DOMAINS = new Set([
  'amazon.com', 'amazonaws.com', 'aws.amazon.com',
  'google.com', 'googlecloud.com',
  'microsoft.com', 'azure.com',
  'digitalocean.com', 'heroku.com', 'vercel.com', 'netlify.com', 'cloudflare.com',
  'github.com', 'atlassian.com', 'slack.com', 'zoom.us', 'notion.so',
  'figma.com', 'openai.com', 'anthropic.com', 'monday.com',
  'sendgrid.com', 'mailchimp.com', 'twilio.com', 'hubspot.com',
  'wolt.com', '10bis.co.il',
  'airbnb.com', 'booking.com',
  'paypal.com', 'stripe.com', 'payoneer.com',
  'shufersal.co.il', 'rami-levy.co.il', 'super-pharm.co.il',
  'cellcom.co.il', 'partner.co.il', 'hot.net.il', 'bezeq.co.il', 'pelephone.co.il',
  'paz.co.il', 'delek.co.il', 'ten.co.il', 'sonol.co.il',
  'harel.co.il', 'migdal.co.il', 'menora.co.il',
  'iec.co.il', 'hagihon.co.il', 'mey-avivim.co.il', 'pazgas.co.il', 'amigas.co.il', 'supergas.co.il',
  'city-pay.co.il', 'mast.co.il', 'yes.co.il',
]);

function extractDomain(email: string): string {
  const clean = email.toLowerCase().replace(/.*<([^>]+)>.*/, '$1');
  const match = clean.match(/@([a-z0-9._-]+)/);
  return match ? match[1] : '';
}

function resolveDomain(domain: string): string | null {
  if (!domain) return null;
  if (DOMAIN_CATEGORY_MAP[domain]) return domain;
  // Try parent (e.g., billing.stripe.com → stripe.com)
  const parts = domain.split('.');
  if (parts.length > 2) {
    const parent = parts.slice(-2).join('.');
    if (DOMAIN_CATEGORY_MAP[parent]) return parent;
  }
  return null;
}

/** Return expense category from sender email domain, or null if unknown. */
export function getDomainCategory(senderEmail: string): string | null {
  const domain = extractDomain(senderEmail);
  const resolved = resolveDomain(domain);
  return resolved ? DOMAIN_CATEGORY_MAP[resolved] : null;
}

/**
 * Returns 'expense' if the sender domain is known to primarily send expense receipts,
 * null if unknown (income is never returned — domain alone is too weak a signal).
 */
export function getDomainTypeHint(senderEmail: string): 'expense' | null {
  const domain = extractDomain(senderEmail);
  if (!domain) return null;
  if (EXPENSE_DOMINANT_DOMAINS.has(domain)) return 'expense';
  const parts = domain.split('.');
  if (parts.length > 2) {
    const parent = parts.slice(-2).join('.');
    if (EXPENSE_DOMINANT_DOMAINS.has(parent)) return 'expense';
  }
  return null;
}

/**
 * Classify email subject to extract preliminary income/expense signal.
 * Returns 'income', 'expense', or null when uncertain.
 */
export function classifySubjectType(subject: string): 'income' | 'expense' | null {
  if (!subject) return null;
  const s = subject.toLowerCase();

  // Income signals in subject (payment received by the business owner)
  const incomePatterns = [
    /תשלום\s*(?:התקבל|נכנס|הועבר)/,
    /payment\s*received/i,
    /invoice\s*paid/i,
    /your\s*payment\s*has\s*been\s*processed/i,
    /we\s*(?:received|got)\s*your\s*payment/i,
  ];
  for (const p of incomePatterns) {
    if (p.test(s)) return 'income';
  }

  // Expense signals in subject (supplier sends invoice/receipt to the business owner)
  const expensePatterns = [
    /subscription\s*(?:renewal|invoice|receipt)/i,
    /your\s*(?:invoice|receipt|order|billing)/i,
    /invoice\s*from/i,
    /receipt\s*from/i,
    /order\s*confirmation/i,
    /payment\s*confirmation/i,
    /חשבון\s*(?:עבור|חודשי|שנתי)/,
    /קבלה\s*על\s*תשלום/,
    /חידוש\s*מנוי/,
  ];
  for (const p of expensePatterns) {
    if (p.test(s)) return 'expense';
  }

  return null;
}

/**
 * Build a short, human-readable transaction title from email metadata.
 * Used as a fallback when AI extraction does not return a description.
 */
export function buildTransactionTitleFromEmail(
  senderName: string,
  subject: string,
  extractedDescription?: string | null,
): string {
  if (extractedDescription && extractedDescription.trim().length > 3) {
    return extractedDescription.trim().slice(0, 120);
  }
  // Clean up generic sender names like "noreply@..."
  const cleanSender = senderName
    .replace(/^(noreply|no-reply|billing|invoices?|receipts?|notifications?)@.*/i, '')
    .trim();

  if (cleanSender && subject && subject !== '(ללא נושא)') {
    return `${cleanSender} — ${subject}`.slice(0, 120);
  }
  if (subject && subject !== '(ללא נושא)') return subject.slice(0, 120);
  return cleanSender || senderName;
}
