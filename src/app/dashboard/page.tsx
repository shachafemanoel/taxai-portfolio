import { redirect } from 'next/navigation';
import { DashboardShell } from '@/components/dashboard/DashboardShell';
import { loadAssistantDashboardData } from '@/lib/dashboard/assistant-context';
import { getSessionUserOrNull } from '@/lib/server/user-session';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getSessionUserOrNull();

  if (!user?.id) {
    redirect('/login');
  }

  const initialContext = await loadAssistantDashboardData(user.id);

  return (
    <DashboardShell
      initialContext={initialContext}
      initialUserName={user.name ?? null}
    />
  );
}
