import { redirect } from 'next/navigation';
import { getUserSession } from '@/lib/server/user-session';
import { getSessionDocumentCounts } from '@/lib/session/session-data-service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import Link from 'next/link';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function SessionDashboardPage({ params }: Props) {
  const { id } = await params;

  const userSession = await getUserSession();
  if (!userSession?.user) {
    redirect('/login');
  }

  const counts = await getSessionDocumentCounts(userSession.user.id, id);

  return (
    <div className="container mx-auto p-6" dir="rtl">
      <h1 className="text-2xl font-bold mb-6">סיכום סשן</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">חשבוניות</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{counts.invoices}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">הוצאות</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{counts.expenses}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">סריקות</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{counts.scanJobs}</p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          href={`/session/${id}/documents`}
          className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm hover:bg-primary/90 transition-colors"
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
