import { redirect } from 'next/navigation';
import { getUserSession } from '@/lib/server/user-session';
import { getSessionStatus } from '@/lib/session/session-data-service';
import { DocumentCoworkerWorkspace } from '@/components/documents/DocumentCoworkerWorkspace';

interface Props {
  params: Promise<{ id: string }>;
}

export default async function SessionDocumentsPage({ params }: Props) {
  const { id } = await params;

  const userSession = await getUserSession();
  if (!userSession?.user) redirect('/login');

  const status = await getSessionStatus(userSession.user.id, id);
  if (!status) redirect('/session');

  return (
    <div className="min-h-dvh bg-[#080e1a]" dir="rtl">
      <DocumentCoworkerWorkspace sessionId={id} />
    </div>
  );
}
