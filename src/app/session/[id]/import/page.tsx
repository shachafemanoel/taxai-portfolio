import { redirect } from 'next/navigation';
import { getUserSession } from '@/lib/server/user-session';
import { getFirestoreTaxSessionById } from '@/lib/session/firestore-tax-session-store';
import { DocumentCoworkerWorkspace } from '@/components/documents/DocumentCoworkerWorkspace';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function SessionImportPage({ params }: Props) {
  const { id } = await params;
  const userSession = await getUserSession();
  if (!userSession?.user) redirect('/login');

  const taxSession = await getFirestoreTaxSessionById(userSession.user.id, id);
  if (!taxSession) redirect('/session');

  return (
    <div className="min-h-dvh bg-[#080e1a]" dir="rtl">
      <DocumentCoworkerWorkspace sessionId={id} />
    </div>
  );
}
