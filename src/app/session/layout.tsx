import { getUserSession } from '@/lib/server/user-session';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

/**
 * Server Component — auth guard for all /session/* routes.
 * If no user session → redirect /login
 */
export default async function SessionLayout({ children }: { children: ReactNode }) {
  const session = await getUserSession();

  if (!session?.user) {
    redirect('/login');
  }

  return (
    <div className="min-h-screen bg-background">
      {children}
    </div>
  );
}
