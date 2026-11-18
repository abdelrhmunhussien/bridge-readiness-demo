import { NextResponse } from "next/server";

/**
 * Proxy for the Interview Gym backend.
 *
 * Only known interview paths are forwarded, so this cannot become an open
 * proxy. Bodies pass through as bytes, which keeps multipart boundaries intact
 * for audio uploads.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };
type Target = { path: string; method: "GET" | "POST"; timeout: number };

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
    return { path: "/api/interview/analyze", method: "POST", timeout: 45_000 };
  }
  if (segments.length === 1 && first === "transcribe") {
    return { path: "/api/interview/transcribe", method: "POST", timeout: 90_000 };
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
  if (method === "POST") {
    const contentType = request.headers.get("content-type") ?? "";
    init.body = await request.arrayBuffer();
    init.headers = contentType ? { "Content-Type": contentType } : {};
  }

  try {
    const upstream = await fetch(`${backendBaseUrl()}${target.path}`, init);
    const body = await upstream.arrayBuffer();
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
        "X-Bridge-Interview-Mode": "live",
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
