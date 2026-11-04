export function isDestructiveScanJobAction(action: string) {
  return ['delete', 'reject', 'soft_delete', 'mark_not_tax_relevant', 'mark_duplicate'].includes(action);
}
