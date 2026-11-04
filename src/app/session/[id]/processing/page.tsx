import { redirect } from 'next/navigation';
import { getUserSession } from '@/lib/server/user-session';
import { getFirestoreTaxSessionById } from '@/lib/session/firestore-tax-session-store';
import { DocumentProcessingFeed } from '@/components/processing/DocumentProcessingFeed';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function ProcessingPage({ params }: Props) {
  const { id } = await params;

  const userSession = await getUserSession();
  if (!userSession?.user) {
    redirect('/login');
  }

  const userId = userSession.user.id;

  const taxSession = await getFirestoreTaxSessionById(userId, id);
  if (!taxSession) redirect('/session');

  return (
    <div className="container mx-auto p-4 md:p-6" dir="rtl">
      <div className="max-w-2xl mx-auto">
        <h1 className="text-2xl font-bold text-white mb-6">מעבד מסמכים...</h1>
        <DocumentProcessingFeed sessionId={id} />
      </div>
    </div>
  );
}
