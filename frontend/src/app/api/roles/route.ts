import { FAST_TIMEOUT_MS, forwardToBackend } from '../../../lib/server/backend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return forwardToBackend(
    request,
    '/api/roles',
    { method: 'GET' },
    FAST_TIMEOUT_MS,
    'Roles could not be loaded. Please try again.',
  );
}
