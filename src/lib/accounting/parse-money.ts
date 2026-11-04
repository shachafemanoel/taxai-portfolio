export interface ParseMoneyOptions {
  allowIdentityLike?: boolean;
  strongContext?: boolean;
}

export interface ParseMoneyResult {
  value: number | null;
  reviewReason?: string;
}

const CURRENCY_RE = /[\u20AA\u20B9₪$€£]|(?:\b(?:ILS|NIS|USD|EUR|GBP)\b)/gi;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function hasMoneyContext(input: string, options?: ParseMoneyOptions): boolean {
  CURRENCY_RE.lastIndex = 0;
  return Boolean(CURRENCY_RE.test(input) || (options?.strongContext && /[.,]/.test(input)));
}

function normalizeCandidate(raw: string): { canonical: string | null; reviewReason?: string } {
  const cleaned = raw
    .trim()
    .replace(CURRENCY_RE, '')
    .replace(/\s+/g, '');

  if (!cleaned) return { canonical: null };
  if (!/^[+-]?\d[\d.,]*$/.test(cleaned)) {
    return { canonical: null, reviewReason: 'Money value contains unsupported characters' };
  }

  const sign = cleaned.startsWith('-') || cleaned.startsWith('+') ? cleaned[0] : '';
  const unsigned = sign ? cleaned.slice(1) : cleaned;
  if (!unsigned) return { canonical: null };

  const dotCount = (unsigned.match(/\./g) || []).length;
  const commaCount = (unsigned.match(/,/g) || []).length;
  const hasDot = dotCount > 0;
  const hasComma = commaCount > 0;

  let canonical: string;
  if (hasDot && hasComma) {
    const lastDot = unsigned.lastIndexOf('.');
    const lastComma = unsigned.lastIndexOf(',');
    const decimalSeparator = lastDot > lastComma ? '.' : ',';
    const thousandsSeparator = decimalSeparator === '.' ? ',' : '.';
    const decimalPart = unsigned.slice(Math.max(lastDot, lastComma) + 1);
    if (decimalPart.length === 0 || decimalPart.length > 2) {
      return { canonical: null, reviewReason: 'Ambiguous decimal separator in money value' };
    }
    const integerPart = unsigned.slice(0, Math.max(lastDot, lastComma));
    const groups = integerPart.split(thousandsSeparator);
    if (groups.length > 1 && !groups.slice(1).every((group) => /^\d{3}$/.test(group))) {
      return { canonical: null, reviewReason: 'Ambiguous thousands separator in money value' };
    }
    canonical =
      decimalSeparator === '.'
        ? unsigned.replace(/,/g, '')
        : unsigned.replace(/\./g, '').replace(',', '.');
  } else if (hasComma) {
    if (commaCount > 1) {
      const groups = unsigned.split(',');
      if (groups[0].length < 1 || !groups.slice(1).every((group) => /^\d{3}$/.test(group))) {
        return { canonical: null, reviewReason: 'Ambiguous comma placement in money value' };
      }
      canonical = groups.join('');
    } else {
      const [before, after] = unsigned.split(',');
      if (!after) return { canonical: null, reviewReason: 'Ambiguous comma in money value' };
      if (after.length === 3 && before.length <= 3) {
        canonical = before + after;
      } else if (after.length <= 2) {
        canonical = `${before}.${after}`;
      } else {
        return { canonical: null, reviewReason: 'Ambiguous comma in money value' };
      }
    }
  } else if (hasDot) {
    if (dotCount > 1) {
      const groups = unsigned.split('.');
      if (groups[0].length < 1 || !groups.slice(1).every((group) => /^\d{3}$/.test(group))) {
        return { canonical: null, reviewReason: 'Ambiguous dot placement in money value' };
      }
      canonical = groups.join('');
    } else {
      const [before, after] = unsigned.split('.');
      if (!after) return { canonical: null, reviewReason: 'Ambiguous dot in money value' };
      if (after.length === 3 && before.length <= 3) {
        canonical = before + after;
      } else if (after.length <= 2) {
        canonical = `${before}.${after}`;
      } else {
        return { canonical: null, reviewReason: 'Ambiguous dot in money value' };
      }
    }
  } else {
    canonical = unsigned;
  }

  return { canonical: `${sign}${canonical}` };
}

export function parseMoneyDetailed(value: unknown, options?: ParseMoneyOptions): ParseMoneyResult {
  if (value == null || value === '') return { value: null };
  if (typeof value === 'number') {
    return Number.isFinite(value) ? { value: round2(value) } : { value: null, reviewReason: 'Money value is not finite' };
  }

  const raw = String(value).trim();
  if (!raw) return { value: null };

  const digitsOnly = raw.replace(/\D/g, '');
  if (
    digitsOnly.length >= 9 &&
    !options?.allowIdentityLike &&
    !hasMoneyContext(raw, options)
  ) {
    return {
      value: null,
      reviewReason: 'Rejected identity-like number without strong money context',
    };
  }

  const normalized = normalizeCandidate(raw);
  if (!normalized.canonical) {
    return { value: null, reviewReason: normalized.reviewReason };
  }

  const parsed = Number(normalized.canonical);
  if (!Number.isFinite(parsed)) {
    return { value: null, reviewReason: 'Money value could not be parsed' };
  }

  return { value: round2(parsed) };
}

export function parseMoney(value: unknown, options?: ParseMoneyOptions): number | null {
  return parseMoneyDetailed(value, options).value;
}
