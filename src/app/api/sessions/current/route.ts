import { NextResponse } from 'next/server';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { ensureOpenTaxSessionForContext } from '@/lib/session/tax-session-service';
import { toErrorResponse } from '@/lib/api/route-errors';
import { withMobileCompat } from '@/lib/services/mobile-response-adapter';
import { snakeCaseKeys } from '@/lib/middleware/mobile-response';

export const GET = withTaxContext(async (context) => {
  try {
    const session = await ensureOpenTaxSessionForContext(context);
    // iOS TaxSession DTO uses snake_case CodingKeys — apply conversion so
    // taxYear → tax_year, periodStart → period_start, etc.
    const payload = snakeCaseKeys(withMobileCompat({ session }, { ok: true, status: 'ok' }));
    const res = NextResponse.json(payload);
    res.headers.set('Cache-Control', 'private, max-age=30, stale-while-revalidate=10');
    return res;
  } catch (error) {
    return toErrorResponse(error, 'Failed to load current session');
  }
});
