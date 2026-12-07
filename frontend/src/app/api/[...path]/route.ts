import { NextResponse } from 'next/server';

import { JSON_LIMIT_BYTES, resolveEndpoint } from '../../../lib/server/allowlist';
import {
  backendUrl,
  bridgeHeaders,
  errorJson,
  readLimitedBody,
  retryAfterHeader,
  safeDetail,
} from '../../../lib/server/backend';

/**
 * Allowlisted catch-all proxy to FastAPI for every endpoint in FRONTEND_HANDOFF.md
 * that has no explicit route of its own. The table lives in lib/server/allowlist.ts.
 *
 * - Unknown path → 404, wrong method → 405, both without contacting the backend.
 * - Outgoing headers are built from scratch (bridgeHeaders): Content-Type, Accept,
 *   Authorization (signed-in user's Supabase token), X-Bridge-Client-IP and
 *   X-Bridge-Proxy-Secret. No browser header is copied.
 * - Bodies are capped (2 MB JSON) and must parse as JSON.
 * - Responses keep FastAPI's status (200/201/204) and JSON. Errors carry only a short
 *   string `detail` (FastAPI's own message, else a fixed fallback) plus Retry-After.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ path: string[] }> };

const STATUS_FALLBACK: Record<number, string> = {
  401: 'Sign in to continue.',
  403: 'Your account does not have access to this.',
  404: 'Not found.',
  409: 'This changed in the meantime. Refresh and try again.',
  422: 'Check the details and try again.',
  429: 'Too many requests. Please wait and try again.',
};

/** Rejects cross-site writes: sign-in rides on cookies, so a foreign page must not trigger them. */
function isCrossSite(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return true;
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.headers.get('host');
  } catch {
    return true;
  }
}

async function proxy(request: Request, context: Context): Promise<NextResponse> {
  const { path } = await context.params;
  const url = new URL(request.url);
  const resolved = resolveEndpoint(request.method, path ?? [], url.searchParams);
  if (resolved.kind === 'not_found') return errorJson('Unknown endpoint.', 404);
  if (resolved.kind === 'method_not_allowed') {
    return errorJson('Method not allowed.', 405, { Allow: resolved.allow.join(', ') });
  }
  const { endpoint, backendPath } = resolved;

  if (request.method !== 'GET' && isCrossSite(request)) return errorJson('Cross-site requests are not allowed.', 403);

  let body: Uint8Array | undefined;
  if (endpoint.body === 'json') {
    const bytes = await readLimitedBody(request, JSON_LIMIT_BYTES);
    if (bytes === null) return errorJson('Request is too large.', 413);
    try {
      JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return errorJson('Invalid JSON request.', 422);
    }
    body = bytes;
  }

  let upstream: Response;
  try {
    upstream = await fetch(backendUrl(backendPath), {
      method: endpoint.method,
      headers: await bridgeHeaders(request, body ? 'application/json' : undefined),
      body: body as BodyInit | undefined,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(endpoint.timeoutMs),
    });
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return errorJson('BRIDGE took too long to respond. Please try again.', 504);
    }
    return errorJson('The BRIDGE service is unavailable right now. Please try again shortly.', 503);
  }

  if (upstream.status === 204) return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });

  const payload: unknown = await upstream.json().catch(() => null);
  if (upstream.ok) {
    if (payload === null) return errorJson('BRIDGE returned an unreadable response. Please try again.', 502);
    return NextResponse.json(payload, { status: upstream.status, headers: { 'Cache-Control': 'no-store' } });
  }
  const status = upstream.status >= 400 && upstream.status <= 599 ? upstream.status : 502;
  // FastAPI's own messages are short, fixed strings (PROJECT_BRIEF.md); anything else
  // (validation arrays, stack traces, HTML) is replaced by a fixed fallback.
  const fallback = STATUS_FALLBACK[status] ?? endpoint.fallback;
  return errorJson(safeDetail(payload, fallback), status, retryAfterHeader(upstream));
}

export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
