import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getUserSession } from '@/lib/server/user-session';
import { getFirestoreTaxSessionById } from '@/lib/session/firestore-tax-session-store';
import { SessionProvider } from '@/lib/session/session-context';
import SessionStatusBanner from '@/components/session/SessionStatusBanner';
import type { TaxSessionStatus } from '@/lib/types/domain';

interface Props {
  children: ReactNode;
  params: Promise<{ id: string }>;
}

export default async function SessionIdLayout({ children, params }: Props) {
  const { id } = await params;

  const userSession = await getUserSession();
  if (!userSession?.user) {
    redirect('/login');
  }

  const userId = userSession.user.id;

  const taxSession = await getFirestoreTaxSessionById(userId, id);

  if (!taxSession || taxSession.userId !== userId) {
    redirect('/session');
  }

  const status = taxSession.status as TaxSessionStatus;

  const navLinks = [
    { href: `/session/${id}/dashboard`, label: 'דשבורד' },
    { href: `/session/${id}/documents`, label: 'מסמכים' },
    { href: `/session/${id}/review`, label: 'תור בדיקה' },
    { href: `/session/${id}/import`, label: 'ייבוא' },
    { href: `/session/${id}/vat`, label: 'מע"מ' },
  ];

  return (
    <SessionProvider initialSessionId={id}>
      <SessionStatusBanner status={status} />
      <nav className="border-b bg-muted/20 px-4 py-2 flex items-center justify-between" dir="rtl">
        <div className="flex gap-1">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-3 py-1.5 text-sm hover:bg-muted transition-colors"
            >
              {link.label}
            </Link>
          ))}
        </div>
        <span className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-medium rounded-md text-emerald-400 border border-emerald-400/30 bg-emerald-400/5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          Session Mode
        </span>
      </nav>
      {children}
    </SessionProvider>
  );
}
