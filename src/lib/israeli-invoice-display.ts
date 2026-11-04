/** מע״מ סטנדרטי בישראל (2025–2026) לחישובי עריכה מהירים בדשבורד */
export const VAT_RATE_IL = 0.18;
export const VAT_DIVISOR_IL = 1 + VAT_RATE_IL;

const CATEGORY_HE: Record<string, string> = {
  office: 'ציוד משרדי',
  fuel: 'דלק',
  food: 'מזון / מסעדות',
  software: 'תוכנה / SaaS',
  transport: 'תחבורה',
  electricity: 'חשמל',
  water: 'מים',
  telecom: 'תקשורת',
  insurance: 'ביטוח',
  rent: 'שכירות',
  accounting: 'הנהלת חשבונות',
  marketing: 'שיווק / פרסום',
  professional_services: 'שירותים מקצועיים',
  other: 'אחר',
};

export function categoryLabelHe(category: string | null | undefined): string | null {
  if (!category) return null;
  return CATEGORY_HE[category] ?? category;
}

const DOCTYPE_HE: Record<string, string> = {
  tax_invoice: 'חשבונית מס',
  receipt: 'קבלה',
  tax_invoice_receipt: 'חשבונית מס קבלה',
  credit_note: 'חשבונית זיכוי',
  order: 'הזמנה',
  delivery_note: 'תעודת משלוח',
  proforma: 'חשבונית עסקה',
};

export function documentTypeLabelHe(type: string | null | undefined): string | null {
  if (!type) return null;
  return DOCTYPE_HE[type] ?? type;
}

const PAYMENT_HE: Record<string, string> = {
  credit_card: 'כרטיס אשראי',
  bank_transfer: 'העברה בנקאית',
  cash: 'מזומן',
  check: 'צ\'ק',
  bit: 'ביט',
  paybox: 'פייבוקס',
  apple_pay: 'אפל פיי',
  google_pay: 'גוגל פיי',
};

export function paymentMethodLabelHe(method: string | null | undefined): string | null {
  if (!method) return null;
  return PAYMENT_HE[method] ?? method;
}

export function formatMoneyHe(amount: number, currency?: string | null): string {
  const c = (currency || 'ILS').toUpperCase();
  const opts: Intl.NumberFormatOptions = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  if (c === 'USD') return `$${amount.toLocaleString('en-US', opts)}`;
  if (c === 'EUR') return `€${amount.toLocaleString('de-DE', opts)}`;
  return `₪${amount.toLocaleString('he-IL', opts)}`;
}

/** מע״מ וסכום לפני מע״מ מתוך סה״כ כולל מע״מ (שיעור 18%) */
export function splitTotalWithVatIl(total: number): { amount: number; vat: number } {
  const amount = Math.round((total / VAT_DIVISOR_IL) * 100) / 100;
  const vat = Math.round((total - amount) * 100) / 100;
  return { amount, vat };
}
