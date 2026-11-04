import { getSettingsFirebase } from '@/lib/firebase/app-data';
import { getUserDisplayName } from '@/lib/firebase/firestore-repository';
import type { ExtractedInvoice } from '@/lib/ai/processor';

export type UploadUiKind = 'invoice' | 'expense' | 'auto';

export type UploadAnalysisContext = {
  userNames: string[];
  /** מספר עוסק / ח.פ. של בעל העסק (אם הוגדר בהגדרות) */
  ownerTaxId?: string;
};

function normalizeName(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/["״']/g, '');
}

/** השוואת שמות בעברית/אנגלית — מילה משותפת או הכללה */
export function namesLikelyMatch(a: string, b: string): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (na.length < 2 || nb.length < 2) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const ta = new Set(na.split(' ').filter((w) => w.length > 1));
  const tb = new Set(nb.split(' ').filter((w) => w.length > 1));
  for (const w of ta) {
    if (tb.has(w)) return true;
  }
  return false;
}

function normalizeTaxId(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const d = String(raw).replace(/\D/g, '');
  if (d.length >= 8 && d.length <= 9) return d.slice(-9).padStart(9, '0');
  return null;
}

/** מסמך מופנה אל בעל העסק (לקוח) — כמעט תמיד הוצאה / חשבונית מספק */
export function ownerNamedInLichvodSection(rawText: string, userNames: string[]): boolean {
  if (!rawText?.trim() || userNames.length === 0) return false;
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const hdr =
    /^[\s,.:;'"״׳-]*(לכבוד|לכבוד:|בכבוד|עבור|שם\s*הלקוח|שם\s*הלקוח:|לקוח\s*:|to\s*:|bill\s*to\s*:)/i;

  for (let i = 0; i < lines.length; i++) {
    if (!hdr.test(lines[i])) continue;
    const parts: string[] = [];
    const afterLabel = lines[i].replace(hdr, '').trim();
    if (afterLabel) parts.push(afterLabel);
    for (let j = i + 1; j < Math.min(i + 1 + 10, lines.length) && parts.join(' ').length < 280; j++) {
      const L = lines[j].trim();
      if (!L) break;
      if (/^(ח\.פ\.|ע\.מ\.|מספר\s|ת\.ז\.|תאריך|סה[״"]כ|total|invoice|דף|page)/i.test(L)) break;
      parts.push(L);
    }
    const blob = parts.join(' ').trim();
    if (!blob) continue;
    for (const un of userNames) {
      if (namesLikelyMatch(blob, un)) return true;
    }
  }
  return false;
}

/** התאמת עוסק מורשה בלבד — אותנטי ל"חשבונית יציאה" של המשתמש */
export function issuerTaxIdMatchesOwner(senderTaxId: string | undefined, ctx: UploadAnalysisContext): boolean {
  const docTax = normalizeTaxId(senderTaxId);
  const ownerTax = normalizeTaxId(ctx.ownerTaxId);
  return !!(docTax && ownerTax && docTax === ownerTax);
}

/** התאמת שם בלבד בין senderName לבעל העסק (חלש — ה-AI לעיתים ממלא את שם הלקוח מ"לכבוד") */
export function issuerNameMatchesOwnerOnly(senderName: string, ctx: UploadAnalysisContext): boolean {
  const sn = (senderName || '').trim();
  if (!sn) return false;
  return ctx.userNames.some((un) => namesLikelyMatch(sn, un));
}

export function issuerLooksLikeOwner(
  senderName: string,
  senderTaxId: string | undefined,
  ctx: UploadAnalysisContext,
): boolean {
  if (issuerTaxIdMatchesOwner(senderTaxId, ctx)) return true;
  return issuerNameMatchesOwnerOnly(senderName, ctx);
}

/**
 * הכנסה = חשבונית שהעסק של המשתמש הנפיק (לקוח משלם לו).
 * הוצאה = חשבונית/קבלה מספק חיצוני.
 */
export function resolveUploadRecordKind(
  uiType: UploadUiKind,
  ai: ExtractedInvoice,
  ctx: UploadAnalysisContext,
): 'invoice' | 'expense' {
  const issuerIsUser = issuerLooksLikeOwner(ai.senderName, ai.senderTaxId, ctx);

  if (uiType === 'invoice') {
    return 'invoice';
  }

  if (uiType === 'expense') {
    if (ai.isIncome === true) return 'invoice';
    if (issuerIsUser) return 'invoice';
    return 'expense';
  }

  // auto
  if (ai.isIncome === true) return 'invoice';
  if (issuerIsUser) return 'invoice';
  return 'expense';
}

export async function getUploadAnalysisContext(
  userId: string,
  sessionDisplayName?: string | null,
): Promise<UploadAnalysisContext> {
  const names: string[] = [];
  if (sessionDisplayName?.trim()) names.push(sessionDisplayName.trim());

  let ownerTaxId: string | undefined;

  try {
    const s = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
    if (s?.userName) names.push(String(s.userName).trim());
    if (s?.userNameHebrew) names.push(String(s.userNameHebrew).trim());
    const tax = s?.ownerTaxId ?? s?.businessTaxId ?? s?.osekMurshe ?? s?.osek ?? s?.taxId;
    if (tax != null && String(tax).trim()) ownerTaxId = String(tax).trim();
  } catch {
    /* ignore */
  }

  try {
    const dn = await getUserDisplayName(userId);
    if (dn?.trim()) names.push(dn.trim());
  } catch {
    /* ignore */
  }

  const userNames = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  return { userNames, ownerTaxId };
}
