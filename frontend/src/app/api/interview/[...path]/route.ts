import { NextResponse } from "next/server";
import { bridgeHeaders, readLimitedBody, retryAfterHeader } from "../../../../lib/server/backend";

/**
 * Proxy for the Interview Gym backend.
 *
 * Only known interview paths are forwarded, so this cannot become an open
 * proxy. Bodies pass through as bytes, which keeps multipart boundaries intact
 * for audio uploads. Bodies are size-capped before buffering, and every timeout
 * stays inside the 65-second proxy limit (AGENTS.md).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };
type Target = { path: string; method: "GET" | "POST"; timeout: number; maxBytes?: number };

// Backend: 25 MB audio limit plus multipart overhead; analyze bodies are small JSON.
const TRANSCRIBE_MAX_BYTES = 25 * 1024 * 1024 + 64 * 1024;
const ANALYZE_MAX_BYTES = 256 * 1024;

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const DEMO_KINDS = new Set(["weak", "strong", "arabic"]);

function backendBaseUrl(): string {
  return (process.env.BACKEND_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
}

function resolveTarget(segments: string[]): Target | null {
  const [first, second] = segments;
  if (segments.length === 1 && first === "scenarios") {
    return { path: "/api/interview/scenarios", method: "GET", timeout: 15_000 };
  }
  if (segments.length === 2 && first === "scenarios" && ID_PATTERN.test(second)) {
    return {
      path: `/api/interview/scenarios/${second}`,
      method: "GET",
      timeout: 15_000,
    };
  }
  if (segments.length === 1 && first === "analyze") {
    return { path: "/api/interview/analyze", method: "POST", timeout: 35_000, maxBytes: ANALYZE_MAX_BYTES };
  }
  if (segments.length === 1 && first === "transcribe") {
    return { path: "/api/interview/transcribe", method: "POST", timeout: 55_000, maxBytes: TRANSCRIBE_MAX_BYTES };
  }
  if (segments.length === 2 && first === "demo" && DEMO_KINDS.has(second)) {
    return { path: `/api/interview/demo/${second}`, method: "GET", timeout: 15_000 };
  }
  return null;
}

async function proxy(
  request: Request,
  context: Context,
  method: "GET" | "POST",
): Promise<NextResponse> {
  const { path } = await context.params;
  const target = resolveTarget(path ?? []);
  if (!target) {
    return NextResponse.json({ detail: "Unknown interview endpoint." }, { status: 404 });
  }
  if (target.method !== method) {
    return NextResponse.json({ detail: "Method not allowed." }, { status: 405 });
  }

  const init: RequestInit = {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(target.timeout),
  };
  let contentType: string | undefined;
  if (method === "POST") {
    contentType = request.headers.get("content-type") || undefined;
    const body = await readLimitedBody(request, target.maxBytes ?? ANALYZE_MAX_BYTES);
    if (body === null) {
      return NextResponse.json({ detail: "The upload is too large." }, { status: 413 });
    }
    init.body = body as BodyInit;
  }
  // Client IP, proxy secret and (when signed in) the access token, on every forward.
  init.headers = await bridgeHeaders(request, contentType);

  try {
    const upstream = await fetch(`${backendBaseUrl()}${target.path}`, init);
    const body = await upstream.arrayBuffer();
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
        "X-Bridge-Interview-Mode": "live",
        ...retryAfterHeader(upstream),
      },
    });
  } catch {
    return NextResponse.json(
      { detail: "The interview service is unavailable. Check that FastAPI is running." },
      { status: 503, headers: { "X-Bridge-Interview-Mode": "down" } },
    );
  }
}

export async function GET(request: Request, context: Context): Promise<NextResponse> {
  return proxy(request, context, "GET");
}

export async function POST(request: Request, context: Context): Promise<NextResponse> {
  return proxy(request, context, "POST");
}
