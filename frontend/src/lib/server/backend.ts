import 'server-only';

import { NextResponse } from 'next/server';

import { getAccessToken } from './auth';

// Server-only helpers for the same-origin /api/* proxy routes.
// BACKEND_API_URL and BRIDGE_PROXY_SECRET are read on the server and never exposed to the browser.

export const AI_TIMEOUT_MS = 65_000;      // routes that wait on an AI call
export const FAST_TIMEOUT_MS = 10_000;    // deterministic routes (roles, score)
export const MAX_JSON_BYTES = 2 * 1024 * 1024;

export function backendUrl(path: string): string {
  const base = (process.env.BACKEND_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');
  return `${base}${path}`;
}

export function errorJson(detail: string, status: number, extraHeaders?: Record<string, string>): NextResponse {
  return NextResponse.json({ detail }, { status, headers: { 'Cache-Control': 'no-store', ...extraHeaders } });
}

const IP_PATTERN = /^[0-9A-Fa-f:.]{2,45}$/;

/**
 * The visitor's IP as seen by the platform in front of Next (Vercel sets x-real-ip and
 * x-forwarded-for; `next dev` sets x-forwarded-for). Only a well-formed address is used.
 * FastAPI trusts it only together with the matching proxy secret.
 */
export function clientIp(request: Request): string | null {
  const candidates = [
    request.headers.get('x-real-ip'),
    request.headers.get('x-forwarded-for')?.split(',')[0],
  ];
  for (const raw of candidates) {
    const value = raw?.trim();
    if (value && IP_PATTERN.test(value)) return value;
  }
  return null;
}

/**
 * Headers every forward to FastAPI carries: the visitor's IP and the shared proxy secret
 * (so rate limits count each visitor, not the Next server), plus the signed-in user's
 * Supabase access token when there is one. Built from scratch: no browser header is
 * copied, so X-Bridge-Admin-Secret (or anything else) can never pass through.
 */
export async function bridgeHeaders(request: Request, contentType?: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (contentType) headers['Content-Type'] = contentType;
  const ip = clientIp(request);
  const secret = process.env.BRIDGE_PROXY_SECRET;
  if (ip) headers['X-Bridge-Client-IP'] = ip;
  if (secret) headers['X-Bridge-Proxy-Secret'] = secret;
  const token = await getAccessToken(request);
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/** A numeric Retry-After from FastAPI, passed on to the browser for 429 and 503. */
export function retryAfterHeader(upstream: Response): Record<string, string> {
  const value = upstream.headers.get('retry-after')?.trim();
  return value && /^\d{1,6}$/.test(value) ? { 'Retry-After': value } : {};
}

export function safeDetail(value: unknown, fallback: string): string {
  if (typeof value === 'object' && value !== null && 'detail' in value) {
    const detail = (value as { detail: unknown }).detail;
    if (typeof detail === 'string' && detail.length > 0 && detail.length <= 300) return detail;
  }
  return fallback;
}

/** Reads the request body, refusing anything larger than `limit` bytes. Returns null when too large. */
export async function readLimitedBody(request: Request, limit: number): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > limit) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Parses a JSON request body with a size cap. */
export async function readJsonBody(request: Request): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  const bytes = await readLimitedBody(request, MAX_JSON_BYTES);
  if (bytes === null) return { ok: false, response: errorJson('Request is too large.', 422) };
  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { ok: false, response: errorJson('Invalid JSON request.', 422) };
  }
}

/**
 * Forwards a request to FastAPI and returns its JSON unchanged on success.
 * Errors are reduced to a short sanitised `detail`; upstream diagnostics never leak.
 * `request` is the incoming browser request: it supplies the client IP and session
 * for bridgeHeaders(). Headers in `init` are limited to Content-Type.
 */
export async function forwardToBackend(
  request: Request,
  path: string,
  init: { method: string; body?: BodyInit; contentType?: string },
  timeoutMs: number,
  fallbackDetail: string,
): Promise<NextResponse> {
  try {
    const upstream = await fetch(backendUrl(path), {
      method: init.method,
      body: init.body,
      headers: await bridgeHeaders(request, init.contentType),
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload: unknown = await upstream.json().catch(() => null);
    if (upstream.ok) {
      if (payload === null) return errorJson('BRIDGE returned an unreadable response. Please try again.', 502);
      return NextResponse.json(payload, { headers: { 'Cache-Control': 'no-store' } });
    }
    const status = upstream.status >= 400 && upstream.status <= 599 ? upstream.status : 502;
    // Only pass BRIDGE's own sanitised messages through; anything else gets the fallback.
    const passThrough = [422, 429, 502, 503, 504].includes(status);
    return errorJson(passThrough ? safeDetail(payload, fallbackDetail) : fallbackDetail, status, retryAfterHeader(upstream));
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return errorJson('BRIDGE took too long to respond. Please try again.', 504);
    }
    return errorJson('The BRIDGE service is unavailable right now. Please try again shortly.', 503);
  }
}
