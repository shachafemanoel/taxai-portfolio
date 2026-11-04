/**
 * תחום חיפוש Gmail לחשבוניות: דואר נכנס (inbox) בלבד, ללא הודעות מרואה החשבון.
 */

export function normalizeEmail(raw: string | undefined | null): string | null {
  if (!raw?.trim()) return null;
  const s = raw.trim().toLowerCase();
  const angle = s.match(/<([^>]+)>/);
  return (angle ? angle[1] : s).trim().toLowerCase() || null;
}

/** האם כותרת From שייכת לרואה החשבון (השוואת כתובת) */
export function isEmailFromAccountant(fromHeader: string, accountantEmail: string | undefined | null): boolean {
  const acc = normalizeEmail(accountantEmail);
  if (!acc) return false;
  const sender = normalizeEmail(fromHeader);
  return sender === acc;
}

/**
 * סיומת לשאילתות חיפוש חשבוניות: רק תיבת דואר נכנס, ולא מהרואה חשבון.
 */
export function gmailInvoiceScanScopeSuffix(accountantEmail: string | undefined | null): string {
  const parts: string[] = ['in:inbox'];
  const acc = normalizeEmail(accountantEmail);
  if (acc) {
    parts.push(`-from:${acc}`);
  }
  return ` ${parts.join(' ')}`;
}
