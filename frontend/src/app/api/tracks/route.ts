import { FAST_TIMEOUT_MS, errorJson, forwardToBackend } from '../../../lib/server/backend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TAG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export async function GET(request: Request) {
  const skills = new URL(request.url).searchParams.get('skills') ?? '';
  const tags = skills.split(',').map((tag) => tag.trim()).filter(Boolean);
  if (tags.length > 20 || !tags.every((tag) => TAG.test(tag))) return errorJson('Invalid skills.', 422);
  return forwardToBackend(
    request,
    `/api/tracks?skills=${encodeURIComponent(tags.join(','))}`,
    { method: 'GET' },
    FAST_TIMEOUT_MS,
    'Tracks could not be loaded. Please try again.',
  );
}
