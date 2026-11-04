import type { TaxSessionStatus } from '@/lib/types/domain';
import type { SessionPermissionKey, SessionStatusConfig } from './session-types';

const STATUS_CONFIGS: Record<TaxSessionStatus, SessionStatusConfig> = {
  open: {
    label: 'פתוח',
    color: 'text-green-600',
    badgeVariant: 'default',
    permissions: {
      upload: true,
      review: true,
      edit: true,
      close: true,
      reopen: false,
    },
  },
  draft_ready: {
    label: 'דוח ממתין לאישור',
    color: 'text-purple-600',
    badgeVariant: 'secondary',
    permissions: {
      upload: true,
      review: true,
      edit: true,
      close: false,
      reopen: false,
    },
  },
  approved: {
    label: 'אושר',
    color: 'text-emerald-600',
    badgeVariant: 'default',
    permissions: {
      upload: false,
      review: false,
      edit: false,
      close: false,
      reopen: true,
    },
  },
  locked: {
    label: 'נעול',
    color: 'text-amber-600',
    badgeVariant: 'secondary',
    permissions: {
      upload: false,
      review: true,
      edit: false,
      close: false,
      reopen: true,
    },
  },
  closed: {
    label: 'סגור',
    color: 'text-blue-600',
    badgeVariant: 'secondary',
    permissions: {
      upload: false,
      review: false,
      edit: false,
      close: false,
      reopen: true,
    },
  },
  archived: {
    label: 'ארכיון',
    color: 'text-gray-500',
    badgeVariant: 'outline',
    permissions: {
      upload: false,
      review: false,
      edit: false,
      close: false,
      reopen: false,
    },
  },
};

export function getSessionStatusConfig(status: TaxSessionStatus): SessionStatusConfig {
  return STATUS_CONFIGS[status] ?? STATUS_CONFIGS.open;
}

const ALLOWED_TRANSITIONS: Partial<Record<TaxSessionStatus, TaxSessionStatus[]>> = {
  open: ['draft_ready', 'locked', 'closed'],
  draft_ready: ['open', 'approved'],
  approved: ['locked'],
  locked: ['open', 'closed'],
  closed: ['archived'],
};

export function canTransitionSessionStatus(
  from: TaxSessionStatus,
  to: TaxSessionStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canReopenSession(session: { status: TaxSessionStatus }): boolean {
  return session.status === 'locked' || session.status === 'closed';
}

export function hasSessionPermission(
  status: TaxSessionStatus,
  permission: SessionPermissionKey,
): boolean {
  return getSessionStatusConfig(status).permissions[permission] ?? false;
}
