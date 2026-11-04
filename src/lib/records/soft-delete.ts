/**
 * Canonical soft-delete predicate for accounting records.
 *
 * A record is considered deleted when `isDeleted === true` OR a `deletedAt`
 * timestamp is present. Legacy records may carry only one of the two fields,
 * so every active-data query and aggregation must exclude records matching
 * either signal. Never hard-delete; tombstones are the sync source of truth.
 */
export function isSoftDeletedRecord(
  record: { isDeleted?: unknown; deletedAt?: unknown } | null | undefined,
): boolean {
  if (!record) return false;
  return record.isDeleted === true || Boolean(record.deletedAt);
}
