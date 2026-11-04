import { getUserSession } from '@/lib/server/user-session';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { listFirestoreTaxSessions } from '@/lib/session/firestore-tax-session-store';
import { getSessionDocumentCounts } from '@/lib/session/session-data-service';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';

const STATUS_LABELS: Record<string, string> = {
  open: 'פתוח',
  locked: 'נעול',
  closed: 'סגור',
  archived: 'ארכיון',
};

/**
 * Server Component — lists all TaxSessions for the authenticated user.
 * Auto-redirects if exactly one open session exists.
 */
export default async function SessionsPage() {
  const userSession = await getUserSession();
  if (!userSession?.user) {
    redirect('/login');
  }

  const userId = userSession.user.id;

  const sessions = await listFirestoreTaxSessions(userId);
  const taxSessions = await Promise.all(
    sessions.map(async (s) => {
      const counts = await getSessionDocumentCounts(userId, s.id);
      return {
        ...s,
        _count: {
          invoices: counts.invoices,
          expenses: counts.expenses,
          scanJobs: counts.scanJobs,
        },
      };
    }),
  );

  const openSessions = taxSessions.filter((s) => s.status === 'open');
  if (openSessions.length === 1) {
    redirect(`/session/${openSessions[0].id}`);
  }

  async function createSession() {
    'use server';
    const userSession = await getUserSession();
    if (!userSession?.user) return;

    const { ensureOpenTaxSessionForContext } = await import(
      '@/lib/session/tax-session-service'
    );
    const { loadBusinessContext } = await import(
      '@/lib/gateway/context-repository'
    );

    const business = await loadBusinessContext(userSession.user.id);
    const ctx = { userId: userSession.user.id, business };
    const newSession = await ensureOpenTaxSessionForContext(ctx);

    revalidatePath('/session');
    redirect(`/session/${newSession.id}`);
  }

  return (
    <div className="container mx-auto p-6" dir="rtl">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-2xl font-bold">ניהול סשנים</h1>
        <form action={createSession}>
          <Button type="submit">צור session חדש</Button>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {taxSessions.map((s) => (
          <Link key={s.id} href={`/session/${s.id}`}>
            <Card className="hover:border-primary transition-colors cursor-pointer group">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-lg group-hover:text-primary transition-colors">
                  {new Date(s.periodStart).toLocaleDateString('he-IL', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </CardTitle>
                <Badge variant={s.status === 'open' ? 'default' : 'secondary'}>
                  {STATUS_LABELS[s.status] ?? s.status}
                </Badge>
              </CardHeader>
              <CardContent>
                <div className="text-sm text-muted-foreground space-y-1">
                  <div className="flex justify-between">
                    <span>חשבוניות:</span>
                    <span className="font-medium text-foreground">{s._count.invoices}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>הוצאות:</span>
                    <span className="font-medium text-foreground">{s._count.expenses}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>סריקות:</span>
                    <span className="font-medium text-foreground">{s._count.scanJobs}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}

        {taxSessions.length === 0 && (
          <div className="col-span-full text-center py-20 border-2 border-dashed rounded-lg bg-muted/20">
            <p className="text-muted-foreground">
              לא נמצאו סשנים פעילים. לחץ על הכפתור כדי להתחיל.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
