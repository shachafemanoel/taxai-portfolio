import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    ok: true,
    status: 'ok',
    service: 'auto-invoice-backend',
    timestamp: new Date().toISOString(),
  });
}
