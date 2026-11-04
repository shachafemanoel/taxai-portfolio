import { redirect } from 'next/navigation';
import { getUserSession } from '@/lib/server/user-session';
import { getFirestoreTaxSessionById } from '@/lib/session/firestore-tax-session-store';
import {
  listAllInvoiceDocsForUser,
  listAllExpenseDocsForUser,
  listAllScanJobDocsForUser,
} from '@/lib/firebase/firestore-repository';
import { getSessionStatusLabel } from '@/lib/session/session-ui';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function SessionOverviewPage({ params }: Props) {
  const { id } = await params;

  const userSession = await getUserSession();
  if (!userSession?.user) {
    redirect('/login');
  }

  const userId = userSession.user.id;

  const taxSession = await getFirestoreTaxSessionById(userId, id);
  if (!taxSession) {
    redirect('/session');
  }

  const [allInvoices, allExpenses, allScanJobs] = await Promise.all([
    listAllInvoiceDocsForUser(userId),
    listAllExpenseDocsForUser(userId),
    listAllScanJobDocsForUser(userId),
  ]);

  const invoices = allInvoices.filter((i) => i.data.taxSessionId === id && !i.data.deletedAt).length;
  const expenses = allExpenses.filter((e) => e.data.taxSessionId === id && !e.data.deletedAt).length;
  const scanJobs = allScanJobs.filter((s) => s.data.taxSessionId === id).length;

  return (
    <div className="container mx-auto p-6" dir="rtl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">
          {new Date(taxSession.periodStart).toLocaleDateString('he-IL', {
            month: 'long',
            year: 'numeric',
          })}
        </h1>
        <div className="flex items-center gap-2 mt-2">
          <Badge variant={taxSession.status === 'open' ? 'default' : 'secondary'}>
            {getSessionStatusLabel(taxSession.status)}
          </Badge>
          <span className="text-sm text-muted-foreground">שנת מס {taxSession.taxYear}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">חשבוניות</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{invoices}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">הוצאות</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{expenses}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">סריקות</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{scanJobs}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          href={`/session/${id}/dashboard`}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm hover:bg-primary/90 transition-colors"
        >
          דשבורד
        </Link>
        <Link
          href={`/session/${id}/documents`}
          className="px-4 py-2 border rounded-md text-sm hover:bg-muted transition-colors"
        >
          מסמכים
        </Link>
        <Link
          href={`/session/${id}/review`}
          className="px-4 py-2 border rounded-md text-sm hover:bg-muted transition-colors"
        >
          תור בדיקה
        </Link>
        <Link
          href={`/session/${id}/import`}
          className="px-4 py-2 border rounded-md text-sm hover:bg-muted transition-colors"
        >
          ייבוא
        </Link>
        <Link
          href={`/session/${id}/vat`}
          className="px-4 py-2 border rounded-md text-sm hover:bg-muted transition-colors"
        >
          מע&quot;מ
        </Link>
      </div>
    </div>
  );
}
