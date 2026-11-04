import type { TaxSessionStatus } from '@/lib/types/domain';
import { getSessionStatusConfig } from './session-status-policy';

export function getSessionStatusLabel(status: TaxSessionStatus): string {
  return getSessionStatusConfig(status).label;
}

export function getSessionStatusColor(status: TaxSessionStatus): string {
  return getSessionStatusConfig(status).color;
}

export function isSessionEditable(status: TaxSessionStatus): boolean {
  return getSessionStatusConfig(status).permissions.edit === true;
}
