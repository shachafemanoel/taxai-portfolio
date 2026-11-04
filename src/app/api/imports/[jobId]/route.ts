import { NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getImportJob } from '@/features/gmail-import/gmail-import-service';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  try {
    const user = await getSessionUserOrNull(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { jobId } = await params;
    const job = await getImportJob(user.id, jobId);
    if (!job) {
      return NextResponse.json({ success: false, error: 'Job not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: job });
  } catch (err) {
    console.error('[GET /api/imports/[jobId]]', err);
    return NextResponse.json({ success: false, error: 'Failed to get job' }, { status: 500 });
  }
}
