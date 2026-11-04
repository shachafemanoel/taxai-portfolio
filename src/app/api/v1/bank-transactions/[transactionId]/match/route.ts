import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { applyBankMatch, bankMatchActionSchema } from '@/lib/mobile/bank-statements';

type Context = { params: Promise<{ transactionId: string }> };

export const POST = withMobileApiAuth<Context>(async (request, user, context) => {
  const parsed = bankMatchActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse('INVALID_MATCH_ACTION', 'Invalid match action', parsed.error.flatten(), 400);
  const { transactionId } = await context!.params;
  try {
    const result = await applyBankMatch(user.id, transactionId, parsed.data);
    return result
      ? successResponse(result)
      : errorResponse('BANK_TRANSACTION_NOT_FOUND', 'Bank transaction not found', undefined, 404);
  } catch (error) {
    if (error instanceof Error && error.message === 'MATCH_DOCUMENT_NOT_FOUND') {
      return errorResponse('MATCH_DOCUMENT_NOT_FOUND', 'The selected document does not exist', undefined, 409);
    }
    throw error;
  }
});
