import { AI_TIMEOUT_MS, errorJson, forwardToBackend, readJsonBody } from '../../../lib/server/backend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isAnalyzeShape(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const body = value as Record<string, unknown>;
  return typeof body.roleId === 'string' && body.roleId.length > 0 &&
    typeof body.profile === 'object' && body.profile !== null &&
    Array.isArray(body.evidence);
}

export async function POST(request: Request) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  if (!isAnalyzeShape(parsed.body)) return errorJson('Provide a role, a profile and your evidence.', 422);
  return forwardToBackend(
    '/api/analyze',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.body) },
    AI_TIMEOUT_MS,
    'The report could not be prepared. Please try again.',
  );
}
