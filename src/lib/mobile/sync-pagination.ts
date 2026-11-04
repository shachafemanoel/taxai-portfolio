import { mobileUpdatedAt } from './sync-dto';
import { createHmac, timingSafeEqual } from 'node:crypto';

export class MobileSyncInputError extends Error {
  constructor(
    public readonly code: 'INVALID_CURSOR' | 'INVALID_REQUEST',
    message: string,
  ) {
    super(message);
  }
}

export type CursorData = { updatedAt: string; id: string; pullStartedAt?: string };

function cursorSigningSecret(): string {
  const secret = process.env.MOBILE_SYNC_CURSOR_SECRET
    ?? process.env.NEXTAUTH_SECRET
    ?? process.env.AUTH_SECRET
    ?? process.env.FIREBASE_PRIVATE_KEY;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Missing mobile sync cursor signing secret');
  }
  return 'mobile-sync-cursor-development-secret';
}

function cursorSignature(updatedAt: string, id: string, pullStartedAt: string): string {
  return createHmac('sha256', cursorSigningSecret())
    .update(`${updatedAt}\n${id}\n${pullStartedAt}`)
    .digest('base64url');
}

function isValidCursorSignature(updatedAt: string, id: string, pullStartedAt: string, signature: unknown): boolean {
  if (typeof signature !== 'string') return false;
  const expected = Buffer.from(cursorSignature(updatedAt, id, pullStartedAt));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function parseSince(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new MobileSyncInputError('INVALID_REQUEST', 'Invalid since timestamp');
  }
  return date;
}

export function decodeCursor(cursor: string | null | undefined): CursorData | null {
  if (!cursor) return null;
  try {
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf-8'));
    const rawUpdatedAt = decoded?.u ?? decoded?.updatedAt;
    const rawId = decoded?.i ?? decoded?.id;
    const rawPullStartedAt = decoded?.p ?? decoded?.pullStartedAt;
    const rawSignature = decoded?.s ?? decoded?.signature;
    if (typeof rawUpdatedAt !== 'string' || typeof rawId !== 'string') {
      throw new Error('Malformed cursor');
    }
    const updatedAt = new Date(rawUpdatedAt);
    if (Number.isNaN(updatedAt.getTime())) {
      throw new Error('Malformed cursor date');
    }
    if (rawPullStartedAt !== undefined) {
      if (typeof rawPullStartedAt !== 'string' || Number.isNaN(new Date(rawPullStartedAt).getTime())) {
        throw new Error('Malformed cursor boundary');
      }
      if (!isValidCursorSignature(rawUpdatedAt, rawId, rawPullStartedAt, rawSignature)) {
        throw new Error('Malformed cursor signature');
      }
    }
    return { updatedAt: rawUpdatedAt, id: rawId, pullStartedAt: rawPullStartedAt };
  } catch {
    throw new MobileSyncInputError('INVALID_CURSOR', 'Invalid sync cursor');
  }
}

export function encodeCursor(updatedAt: string, id: string, pullStartedAt?: string): string {
  return Buffer.from(JSON.stringify({
    u: updatedAt,
    i: id,
    ...(pullStartedAt ? { p: pullStartedAt, s: cursorSignature(updatedAt, id, pullStartedAt) } : {}),
  })).toString('base64url');
}

export function filterSortAndPageRecords<T extends Record<string, unknown>>(
  records: T[],
  params: {
    sinceDate: Date | null;
    cursorData: CursorData | null;
    limit: number;
    boundaryDate?: Date | null;
    boundary: string;
  },
): { page: T[]; nextCursor: string | null; hasMore: boolean; totalCount: number } {
  const pageSize = Math.min(Math.max(params.limit, 1), 200);
  let filtered = records;

  if (params.sinceDate) {
    filtered = filtered.filter((row) => {
      const updatedAt = new Date(mobileUpdatedAt(row));
      return updatedAt.getTime() > params.sinceDate!.getTime();
    });
  }

  if (params.boundaryDate) {
    filtered = filtered.filter((row) => {
      const updatedAt = new Date(mobileUpdatedAt(row));
      return updatedAt.getTime() <= params.boundaryDate!.getTime();
    });
  }

  filtered = [...filtered].sort((a, b) => {
    const aDate = mobileUpdatedAt(a);
    const bDate = mobileUpdatedAt(b);
    return aDate.localeCompare(bDate) || String(a.id || '').localeCompare(String(b.id || ''));
  });

  const totalCount = filtered.length;

  if (params.cursorData) {
    const nextIndex = filtered.findIndex((row) => {
      const rowDate = mobileUpdatedAt(row);
      const rowId = String(row.id || '');
      return rowDate > params.cursorData!.updatedAt ||
        (rowDate === params.cursorData!.updatedAt && rowId > params.cursorData!.id);
    });
    filtered = nextIndex === -1 ? [] : filtered.slice(nextIndex);
  }

  const page = filtered.slice(0, pageSize);
  const hasMore = filtered.length > pageSize;
  const lastItem = page[page.length - 1];
  const nextCursor = hasMore && lastItem
    ? encodeCursor(mobileUpdatedAt(lastItem), String(lastItem.id), params.boundary)
    : null;

  return { page, nextCursor, hasMore, totalCount };
}
