import { NextResponse } from 'next/server';
import { getSessionUserOrNull } from '@/lib/server/user-session';
import { getExportJob } from '@/features/exports/export-service';
import { successResponse } from '@/lib/middleware/mobile-response';

export async function GET(req: Request, { params }: { params: Promise<{ exportId: string }> }) {
  const user = await getSessionUserOrNull(req);
  if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

  const { exportId } = await params;
  const job = await getExportJob(user.id, exportId);
  if (!job) return NextResponse.json({ success: false, error: 'Export not found' }, { status: 404 });
  return successResponse(job);
}
