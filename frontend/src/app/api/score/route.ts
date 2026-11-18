import { FAST_TIMEOUT_MS, errorJson, forwardToBackend, readJsonBody } from '../../../lib/server/backend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isScoreShape(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const body = value as Record<string, unknown>;
  return typeof body.roleId === 'string' && body.roleId.length > 0 &&
    typeof body.profile === 'object' && body.profile !== null &&
    Array.isArray(body.evidence) && Array.isArray(body.links) && Array.isArray(body.whatIf);
}

export async function POST(request: Request) {
  const parsed = await readJsonBody(request);
  if (!parsed.ok) return parsed.response;
  if (!isScoreShape(parsed.body)) return errorJson('Provide a role, profile, evidence, links and what-if entries.', 422);
  return forwardToBackend(
    '/api/score',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed.body) },
    FAST_TIMEOUT_MS,
    'The what-if score could not be calculated. Please try again.',
  );
}
