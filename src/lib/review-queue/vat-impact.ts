import { VAT_DEDUCTION_RULES } from '@/lib/vat/types';

export interface VatImpactPreview {
  grossAmount: number;
  vatAmount: number;
  deductibleVat: number;
  blockedVat: number;
  vatRate: number;
  category: string;
  deductibleRatio: number;
}

export function computeVatImpactPreview(params: {
  kind: 'invoice' | 'expense';
  totalAmount: number;
  vat: number;
  category?: string | null;
}): VatImpactPreview {
  const { kind, totalAmount, vat, category } = params;
  const grossAmount = totalAmount;
  const vatAmount = vat;
  const vatRate = grossAmount > 0 ? vatAmount / grossAmount : 0;

  if (kind === 'invoice') {
    // Output VAT — fully owed to tax authority
    return {
      grossAmount,
      vatAmount,
      deductibleVat: vatAmount,
      blockedVat: 0,
      vatRate,
      category: category ?? 'income',
      deductibleRatio: 1,
    };
  }

  // Expense — apply Israeli input VAT deduction rules
  const rule = category ? VAT_DEDUCTION_RULES[category] : undefined;
  const deductibleRatio = rule?.deductibleRatio ?? 1;
  const deductibleVat = Math.round(vatAmount * deductibleRatio * 100) / 100;
  const blockedVat = Math.round((vatAmount - deductibleVat) * 100) / 100;

  return {
    grossAmount,
    vatAmount,
    deductibleVat,
    blockedVat,
    vatRate,
    category: category ?? 'other',
    deductibleRatio,
  };
}
