import { NextResponse } from 'next/server';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { buildMobileOfflineExport } from '@/lib/mobile/offline-export';

const gzipAsync = promisify(gzip);

export const GET = withMobileApiAuth(async (req, user) => {
  let payload;
  try {
    payload = await buildMobileOfflineExport({
      id: user.id,
      name: user.name,
      email: user.email,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new NextResponse(
      JSON.stringify({ success: false, error: { code: 'EXPORT_BUILD_FAILED', message } }),
      { status: 500, headers: { 'content-type': 'application/json' } },
    );
  }

  // Compact JSON (no pretty-print) saves ~30% size vs null, 2 formatting.
  const json = JSON.stringify(payload);
  const filename = `vega-offline-export-${Date.now()}.json`;

  // Compress if the client supports gzip (iOS URLSession does automatically).
  const acceptEncoding = req.headers.get('accept-encoding') ?? '';
  if (acceptEncoding.includes('gzip')) {
    try {
      const compressed = await gzipAsync(Buffer.from(json, 'utf-8'));
      return new NextResponse(compressed, {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'content-encoding': 'gzip',
          'content-disposition': `attachment; filename="${filename}"`,
          'cache-control': 'no-store',
        },
      });
    } catch {
      // Fall through to uncompressed response if gzip fails
    }
  }

  return new NextResponse(json, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    },
  });
});
