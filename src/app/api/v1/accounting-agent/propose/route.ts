import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import {
  accountingProposalInputSchema,
  requestAccountingProposal,
} from '@/lib/accounting-agent/client';

export const POST = withMobileApiAuth(async (request) => {
  if (process.env.ACCOUNTING_AGENT_ENABLED !== 'true') {
    return errorResponse('FEATURE_DISABLED', 'Accounting agent is not enabled', undefined, 503);
  }
  const parsed = accountingProposalInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return errorResponse('INVALID_AGENT_REQUEST', 'Invalid accounting proposal request', parsed.error.flatten(), 400);
  }
  try {
    return successResponse(await requestAccountingProposal(parsed.data));
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'ACCOUNTING_AGENT_NOT_CONFIGURED') {
      return errorResponse('AGENT_NOT_CONFIGURED', 'Accounting agent service is not configured', undefined, 503);
    }
    return errorResponse('AGENT_UNAVAILABLE', 'Accounting agent is temporarily unavailable', undefined, 502);
  }
});
