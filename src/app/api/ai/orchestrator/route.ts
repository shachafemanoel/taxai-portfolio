import { NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { accountingOrchestratorFlow } from '@/lib/ai/workflows/accounting-orchestrator.flow';

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUserOrNull(req);
    if (!sessionUser?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();

    // Pass the userId into the payload for the orchestrator
    const payload = {
      ...body,
      userId: sessionUser.id,
    };

    const result = await accountingOrchestratorFlow(payload);

    return NextResponse.json(result);
  } catch (error) {
    console.error('[Orchestrator API] Error:', error);
    return NextResponse.json(
      { error: 'Orchestrator request failed', details: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
