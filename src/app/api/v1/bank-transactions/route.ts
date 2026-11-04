import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { successResponse } from '@/lib/middleware/mobile-response';
import { listBankTransactions } from '@/lib/mobile/bank-statements';

export const GET = withMobileApiAuth(async (request, user) => {
  const query = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number(query.get('limit')) || 100, 1), 250);
  const transactions = await listBankTransactions(user.id, {
    status: query.get('status'),
    importId: query.get('import_id'),
    limit,
  });
  return successResponse({ transactions });
});
