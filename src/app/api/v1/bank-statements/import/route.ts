import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { bankStatementImportSchema, importBankStatement } from '@/lib/mobile/bank-statements';

export const POST = withMobileApiAuth(async (request, user) => {
  const parsed = bankStatementImportSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return errorResponse('INVALID_BANK_STATEMENT', 'Invalid bank statement payload', parsed.error.flatten(), 400);
  }
  const result = await importBankStatement(user.id, parsed.data, request.headers.get('idempotency-key'));
  return successResponse(result, result.replayed ? 200 : 201);
});
