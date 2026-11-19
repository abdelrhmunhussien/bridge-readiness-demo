import { NextResponse } from 'next/server';

import type { AnalyzeReadinessRequest } from '../../../lib/api';
import { createExplicitDemoFallback } from '../../../lib/demoFallback';
import { bridgeHeaders, retryAfterHeader } from '../../../lib/server/backend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fallbackEnabled = () => process.env.ENABLE_FRONTEND_DEMO_FALLBACK === 'true';

function isRequestShape(value: unknown): value is AnalyzeReadinessRequest {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<AnalyzeReadinessRequest>;
  return typeof candidate.profile === 'object' && candidate.profile !== null &&
    (typeof candidate.opportunity === 'object' && candidate.opportunity !== null ||
      typeof candidate.opportunityText === 'string' && candidate.opportunityText.trim().length > 0);
}

function safeDetail(value: unknown, fallback: string): string {
  if (typeof value === 'object' && value !== null && 'detail' in value &&
      typeof value.detail === 'string' && value.detail.length <= 300) {
    return value.detail;
  }
  return fallback;
}

function demoResponse(request: AnalyzeReadinessRequest): NextResponse {
  return NextResponse.json(createExplicitDemoFallback(request), {
    headers: { 'X-Bridge-Analysis-Mode': 'demo-fallback' },
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ detail: 'Invalid JSON request.' }, { status: 422 });
  }
  if (!isRequestShape(body)) {
    return NextResponse.json({ detail: 'Provide a profile and one opportunity input.' }, { status: 422 });
  }

  const backendBaseUrl = (process.env.BACKEND_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');
  try {
    const upstream = await fetch(`${backendBaseUrl}/api/analyze-readiness`, {
      method: 'POST',
      headers: await bridgeHeaders(request, 'application/json'),
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(65_000),
    });
    const upstreamBody: unknown = await upstream.json().catch(() => null);
    if (upstream.ok) {
      return NextResponse.json(upstreamBody, {
        headers: { 'X-Bridge-Analysis-Mode': 'live' },
      });
    }
    if (fallbackEnabled() && upstream.status >= 500) return demoResponse(body);
    return NextResponse.json({
      detail: safeDetail(upstreamBody, 'Readiness analysis could not be completed. Please try again.'),
    }, {
      status: upstream.status >= 400 && upstream.status <= 599 ? upstream.status : 502,
      headers: retryAfterHeader(upstream),
    });
  } catch {
    if (fallbackEnabled()) return demoResponse(body);
    return NextResponse.json({
      detail: 'The readiness service is unavailable. Check that FastAPI is running, then try again.',
    }, { status: 503 });
  }
}
