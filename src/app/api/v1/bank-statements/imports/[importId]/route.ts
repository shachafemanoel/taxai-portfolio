import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { getBankStatementImport } from '@/lib/mobile/bank-statements';

type Context = { params: Promise<{ importId: string }> };

export const GET = withMobileApiAuth<Context>(async (_request, user, context) => {
  const { importId } = await context!.params;
  const result = await getBankStatementImport(user.id, importId);
  return result
    ? successResponse(result)
    : errorResponse('BANK_IMPORT_NOT_FOUND', 'Bank statement import not found', undefined, 404);
});
