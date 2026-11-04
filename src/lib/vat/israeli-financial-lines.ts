import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';

export type FinancialSourceRole = 'primary_invoice' | 'supporting_report' | 'unknown';

export interface IsraeliFinancialExtraction {
  amount: number;
  vat: number;
  totalAmount: number;
  currency: string;
  evidenceLabel: string;
  confidence: number;
  vatMatches: boolean;
  sourceRole: FinancialSourceRole;
}

export interface IsraeliFinancialExtractionOptions {
  currency?: string | null;
  fileName?: string | null;
  sourceRole?: FinancialSourceRole;
  vatRate?: number;
}

type MoneyHit = {
  value: number;
  raw: string;
  index: number;
};

const MONEY_RE = /(?<![\d.,])(\d{1,3}(?:[,.]\d{3})*[,.]\d{2}|\d+[,.]\d{2})(?![\d.,])/g;
const EPS = 0.08;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function parseIsraeliMoney(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;

  const lastDot = value.lastIndexOf('.');
  const lastComma = value.lastIndexOf(',');
  const decimal = lastDot > lastComma ? '.' : ',';
  const normalized =
    decimal === ','
      ? value.replace(/\./g, '').replace(',', '.')
      : value.replace(/,/g, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? round2(parsed) : null;
}

function isPercentMatch(line: string, hit: RegExpExecArray): boolean {
  return line.slice(hit.index + hit[0].length, hit.index + hit[0].length + 2).includes('%');
}

function moneyHits(line: string): MoneyHit[] {
  const hits: MoneyHit[] = [];
  MONEY_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = MONEY_RE.exec(line))) {
    if (isPercentMatch(line, match)) continue;
    const value = parseIsraeliMoney(match[1]);
    if (value != null) hits.push({ value, raw: match[1], index: match.index });
  }
  return hits;
}

function normalizeLabel(line: string): string {
  return line
    .replace(/[״"]/g, '"')
    .replace(/[׳']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function linesWithContext(text: string) {
  return text
    .split(/\r?\n/)
    .map((raw, index) => ({ raw, label: normalizeLabel(raw), index }))
    .filter((line) => line.label.length > 0);
}

function looksLikeSupportingReport(text: string, fileName?: string | null): boolean {
  const combined = `${fileName || ''}\n${text}`;
  return (
    /(?:^|[_-])D[12]_\d{6}\.pdf$/i.test(fileName || '') ||
    /דו["']?ח\s+(?:ריכוז|פירוט)|רכישות\s+(?:ריכוז|פירוט)|לתשלוםהנחה|ברוטו\s*רכישות/.test(combined)
  );
}

function hasSubtotalLabel(label: string): boolean {
  return /לפני\s*מע|סכום\s*לפני|סה["']?כ\s+לפני|כ["']?סה\s+לפני|מ["']?עמ\s+ינפל\s+כ["']?הס|מ["']?עמב\s+בייח\s+כ["']?הס/.test(label);
}

function hasVatLabel(label: string): boolean {
  if (/לפני\s*מע|כולל\s*מע|מ["']?עמ\s+(?:אלל|ללוכ)|מ["']?עמב\s+בייח/.test(label)) return false;
  return /מע["']?מ|מ["']?עמ|מס\s*ערך\s*מוסף|vat/i.test(label);
}

function hasExplicitTotalLabel(label: string): boolean {
  return /לתשלום.*(?:סה["']?כ|כ["']?סה)|(?:סה["']?כ|כ["']?סה).*לתשלום|םולשתל.*כ["']?הס|כ["']?הס.*םולשתל|םוכסב|amount\s+due|total\s+due/i.test(label);
}

function hasGenericTotalLabel(label: string): boolean {
  if (hasSubtotalLabel(label)) return false;
  return /(?:^|[^א-ת])סה["']?כ|כ["']?סה|כ["']?הס|grand\s+total|^total\b/i.test(label);
}

function chooseMoneyNear(
  entries: ReturnType<typeof linesWithContext>,
  lineIndex: number,
  radius: number,
): MoneyHit | null {
  const same = moneyHits(entries[lineIndex].raw);
  if (same.length) return same[same.length - 1];

  for (let distance = 1; distance <= radius; distance++) {
    const before = entries[lineIndex - distance];
    if (before) {
      const hits = moneyHits(before.raw);
      if (hits.length) return hits[hits.length - 1];
    }

    const after = entries[lineIndex + distance];
    if (after) {
      const hits = moneyHits(after.raw);
      if (hits.length) return hits[hits.length - 1];
    }
  }

  return null;
}

function findCandidate(
  entries: ReturnType<typeof linesWithContext>,
  predicate: (label: string) => boolean,
  opts: { radius: number; last?: boolean },
) {
  const candidates: Array<{ value: number; label: string; line: number }> = [];
  for (let i = 0; i < entries.length; i++) {
    if (!predicate(entries[i].label)) continue;
    const hit = chooseMoneyNear(entries, i, opts.radius);
    if (hit) {
      candidates.push({
        value: hit.value,
        label: entries[i].label,
        line: entries[i].index,
      });
    }
  }
  return opts.last ? candidates.at(-1) || null : candidates[0] || null;
}

function confidentFinancials(params: {
  amount: number | null;
  vat: number | null;
  totalAmount: number | null;
  currency: string;
  vatRate: number;
}) {
  const totalAmount = params.totalAmount ?? 0;
  const amount = params.amount ?? (
    params.vat != null && totalAmount > params.vat ? round2(totalAmount - params.vat) : 0
  );
  const vat = params.vat ?? (
    params.amount != null && totalAmount > params.amount ? round2(totalAmount - params.amount) : 0
  );
  const normalized = normalizeIsraeliVatLine({
    amount,
    vat,
    totalAmount,
    currency: params.currency,
  }, params.vatRate);
  const vatMatches = Math.abs(round2(normalized.amount + normalized.vat) - normalized.totalAmount) <= EPS;
  return {
    amount: round2(normalized.amount),
    vat: round2(normalized.vat),
    totalAmount: round2(normalized.totalAmount),
    vatMatches,
  };
}

export function extractIsraeliFinancialLines(
  text: string,
  options: IsraeliFinancialExtractionOptions = {},
): IsraeliFinancialExtraction | null {
  const rawText = text.trim();
  if (!rawText) return null;

  const entries = linesWithContext(rawText);
  if (!entries.length) return null;

  const currency = String(options.currency || 'ILS').toUpperCase();
  const vatRate = options.vatRate ?? 0.18;
  const inferredSupporting = looksLikeSupportingReport(rawText, options.fileName);
  const sourceRole = options.sourceRole || (inferredSupporting ? 'supporting_report' : 'unknown');

  const subtotalCandidate = findCandidate(entries, hasSubtotalLabel, { radius: 2, last: true });
  const vatCandidate = findCandidate(entries, hasVatLabel, { radius: 4, last: true });
  const explicitTotalCandidate = findCandidate(entries, hasExplicitTotalLabel, { radius: 2, last: true });
  const genericTotalCandidate = findCandidate(entries, hasGenericTotalLabel, { radius: 1, last: true });

  const totalCandidate = explicitTotalCandidate || genericTotalCandidate;
  if (!totalCandidate || totalCandidate.value <= 0) return null;

  const amountInput = subtotalCandidate?.value ?? null;
  const vatInput = vatCandidate?.value ?? null;
  const totalInput = totalCandidate.value;

  const financials = confidentFinancials({
    amount: amountInput,
    vat: vatInput,
    totalAmount: totalInput,
    currency,
    vatRate,
  });

  if (!financials.vatMatches || financials.totalAmount <= 0) return null;

  const hasExplicitBreakdown = (amountInput ?? 0) > 0 || (vatInput ?? 0) > 0;
  const hasStrongTotal = Boolean(explicitTotalCandidate);
  let confidence = 0.72;
  if (hasExplicitBreakdown) confidence += 0.14;
  if (amountInput && vatInput) confidence += 0.08;
  if (hasStrongTotal) confidence += 0.08;
  if (sourceRole === 'primary_invoice') confidence += 0.04;
  if (sourceRole === 'supporting_report') confidence -= 0.35;
  confidence = Math.max(0, Math.min(0.99, round2(confidence)));

  if (sourceRole === 'supporting_report' && !hasStrongTotal) return null;

  return {
    ...financials,
    currency,
    evidenceLabel: [
      totalCandidate.label,
      subtotalCandidate?.label ? `subtotal: ${subtotalCandidate.label}` : null,
      vatCandidate?.label ? `vat: ${vatCandidate.label}` : null,
    ].filter(Boolean).join(' | '),
    confidence,
    vatMatches: financials.vatMatches,
    sourceRole,
  };
}

export function applyIsraeliFinancialExtraction<T extends {
  amount?: number;
  vat?: number;
  totalAmount?: number;
  currency?: string;
}>(
  current: T,
  text: string,
  options: IsraeliFinancialExtractionOptions = {},
): { data: T; extraction: IsraeliFinancialExtraction | null; changed: boolean } {
  const extraction = extractIsraeliFinancialLines(text, {
    currency: current.currency || options.currency,
    ...options,
  });

  if (!extraction || extraction.confidence < 0.8) {
    return { data: current, extraction, changed: false };
  }

  const changed =
    Math.abs(Number(current.amount || 0) - extraction.amount) > EPS ||
    Math.abs(Number(current.vat || 0) - extraction.vat) > EPS ||
    Math.abs(Number(current.totalAmount || 0) - extraction.totalAmount) > EPS;

  if (!changed) return { data: current, extraction, changed: false };

  return {
    data: {
      ...current,
      amount: extraction.amount,
      vat: extraction.vat,
      totalAmount: extraction.totalAmount,
      currency: extraction.currency,
    },
    extraction,
    changed: true,
  };
}
