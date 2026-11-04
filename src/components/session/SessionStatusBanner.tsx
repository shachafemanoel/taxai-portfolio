'use client';

import type { TaxSessionStatus } from '@/lib/types/domain';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { getSessionStatusLabel, getSessionStatusColor } from '@/lib/session/session-ui';
import { getSessionStatusConfig } from '@/lib/session/session-status-policy';
import { useSession } from '@/lib/session/session-context';

interface Props {
  status: TaxSessionStatus;
}

export default function SessionStatusBanner({ status }: Props) {
  const config = getSessionStatusConfig(status);
  const router = useRouter();
  const { sessionId } = useSession();

  if (status === 'open') return null;

  const handleReopen = async () => {
    if (!sessionId) return;
    await fetch(`/api/sessions/${sessionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'open' }),
    });
    router.refresh();
  };

  return (
    <div
      className="w-full border-b px-4 py-2 flex items-center justify-between bg-muted/40"
      dir="rtl"
    >
      <div className="flex items-center gap-2">
        <Badge variant={config.badgeVariant}>{getSessionStatusLabel(status)}</Badge>
        <span className={`text-sm ${getSessionStatusColor(status)}`}>
          {status === 'locked' && 'הסשן נעול לעריכה'}
          {status === 'closed' && 'הסשן סגור'}
          {status === 'archived' && 'הסשן בארכיון — לא ניתן לעריכה'}
        </span>
      </div>

      {config.permissions.reopen && (
        <button
          onClick={handleReopen}
          className="text-sm text-primary underline-offset-4 hover:underline"
        >
          פתח מחדש
        </button>
      )}
    </div>
  );
}
