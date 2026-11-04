/**
 * Israeli Tax ID Validation
 *
 * Validates Israeli business/individual tax identifiers:
 * - HP (company): 9 digits with Luhn-like check digit (51-xxxxxxx-x)
 * - Osek Morsheh / Individual: 9-digit Teudat Zehut (ID) with check digit
 * - Amuta (non-profit): 58-xxxxxxx pattern
 */

export interface TaxIdValidationResult {
  valid: boolean;
  type: 'hp' | 'individual' | 'amuta' | 'unknown';
  normalized: string;
  issue?: string;
}

function luhnCheckDigit(digits: number[]): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let val = digits[i];
    if (i % 2 === 0) {
      val *= 1;
    } else {
      val *= 2;
      if (val > 9) val -= 9;
    }
    sum += val;
  }
  return sum % 10 === 0;
}

function israeliIdCheckDigit(id: string): boolean {
  const digits = id.padStart(9, '0').split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let val = digits[i] * ((i % 2) + 1);
    if (val > 9) val -= 9;
    sum += val;
  }
  return sum % 10 === 0;
}

export function validateIsraeliTaxId(rawId: string | null | undefined): TaxIdValidationResult {
  if (!rawId?.trim()) {
    return { valid: false, type: 'unknown', normalized: '', issue: 'missing_tax_id' };
  }

  const cleaned = rawId.replace(/[-\s]/g, '').trim();

  if (!/^\d{5,9}$/.test(cleaned)) {
    return { valid: false, type: 'unknown', normalized: cleaned, issue: 'invalid_format' };
  }

  const padded = cleaned.padStart(9, '0');

  if (padded.startsWith('58')) {
    return {
      valid: padded.length === 9,
      type: 'amuta',
      normalized: padded,
      issue: padded.length !== 9 ? 'invalid_amuta_length' : undefined,
    };
  }

  if (padded.startsWith('51') || padded.startsWith('52') || padded.startsWith('53') || padded.startsWith('54') || padded.startsWith('55') || padded.startsWith('56')) {
    const valid = israeliIdCheckDigit(padded);
    return {
      valid,
      type: 'hp',
      normalized: padded,
      issue: valid ? undefined : 'invalid_check_digit',
    };
  }

  const valid = israeliIdCheckDigit(padded);
  return {
    valid,
    type: 'individual',
    normalized: padded,
    issue: valid ? undefined : 'invalid_check_digit',
  };
}

export function isValidIsraeliTaxId(rawId: string | null | undefined): boolean {
  return validateIsraeliTaxId(rawId).valid;
}
