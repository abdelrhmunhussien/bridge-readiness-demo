import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function safeDetail(value: unknown, fallback: string): string {
  if (typeof value === 'object' && value !== null && 'detail' in value &&
      typeof value.detail === 'string' && value.detail.length <= 300) {
    return value.detail;
  }
  return fallback;
}

export async function GET(): Promise<NextResponse> {
  const backendBaseUrl = (process.env.BACKEND_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');
  try {
    const upstream = await fetch(`${backendBaseUrl}/api/opportunities`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    const upstreamBody: unknown = await upstream.json().catch(() => null);
    if (upstream.ok) {
      return NextResponse.json(upstreamBody, {
        headers: { 'X-Bridge-Data-Mode': 'verified-only' },
      });
    }
    return NextResponse.json({
      detail: safeDetail(upstreamBody, 'Verified opportunities could not be loaded. Please try again.'),
    }, { status: upstream.status >= 400 && upstream.status <= 599 ? upstream.status : 502 });
  } catch {
    return NextResponse.json({
      detail: 'The opportunity service is unavailable. Check that FastAPI is running, then try again.',
    }, { status: 503 });
  }
}
