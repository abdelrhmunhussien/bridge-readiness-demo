import { forwardEvidenceUpload } from '../../../../lib/server/evidenceUpload';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return forwardEvidenceUpload(request, '/api/evidence/linkedin-pdf', { allowExistingEvidence: true });
}
