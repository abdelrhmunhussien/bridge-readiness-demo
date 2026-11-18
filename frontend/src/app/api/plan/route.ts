import { FAST_TIMEOUT_MS, errorJson, forwardToBackend, readJsonBody } from '../../../lib/server/backend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body as Record<string, unknown> | null;
  if (!body || !Array.isArray(body.criteria) || !Array.isArray(body.evidence)) {
    return errorJson('Provide criteria and evidence.', 422);
  }
  return forwardToBackend(
    '/api/plan',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    FAST_TIMEOUT_MS,
    'The learning plan could not be loaded. Please try again.',
  );
}
