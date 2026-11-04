import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';

export const GET = withMobileApiAuth(async (req, _user, ctx) => {
  const legacy = await import('@/app/api/mobile/documents/workspace/route');
  return legacy.GET(req, ctx ?? { params: Promise.resolve({}) });
});
