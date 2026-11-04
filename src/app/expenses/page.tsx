import { redirect } from 'next/navigation';

export const metadata = {
  title: 'Expense Management',
  description: 'Scan and manage business expenses',
};

export default function ExpensesPage() {
  redirect('/dashboard?tab=tracking');
}
