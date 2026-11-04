import { redirect } from 'next/navigation';

export const metadata = {
  title: 'מרכז מע"מ | Auto-Invoice',
  description: 'דוח מע"מ ישראלי — טופס 874 — ניהול ותאימות מע"מ',
};

export default function VATPage() {
  redirect('/dashboard?tab=vat');
}
