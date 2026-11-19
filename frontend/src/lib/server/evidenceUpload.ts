import 'server-only';

import type { NextResponse } from 'next/server';

import { CV_TEXT_MAX_CHARS, UPLOAD_MAX_BYTES } from '../contract';
import { AI_TIMEOUT_MS, errorJson, forwardToBackend, readLimitedBody } from './backend';

// Multipart pass-through for evidence uploads. Enforces the 5 MB limit before
// anything is forwarded, and never logs or stores the file.

const MULTIPART_OVERHEAD = 64 * 1024;
const MAX_EXISTING_EVIDENCE_CHARS = 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt'];

export async function forwardEvidenceUpload(
  request: Request,
  backendPath: string,
  options: { allowExistingEvidence: boolean },
): Promise<NextResponse> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    return errorJson('Send the file or text as multipart form data.', 422);
  }

  const extra = options.allowExistingEvidence ? MAX_EXISTING_EVIDENCE_CHARS : 0;
  const bytes = await readLimitedBody(request, UPLOAD_MAX_BYTES + MULTIPART_OVERHEAD + extra);
  if (bytes === null) return errorJson('The file is larger than 5 MB.', 422);

  let form: FormData;
  try {
    form = await new Response(bytes as BodyInit, { headers: { 'content-type': contentType } }).formData();
  } catch {
    return errorJson('The upload could not be read. Please try again.', 422);
  }

  const file = form.get('file');
  const text = form.get('text');
  const hasFile = file instanceof File;
  const hasText = typeof text === 'string';
  if (hasFile === hasText) return errorJson('Provide either a file or pasted text.', 422);
  // LinkedIn is a second source only as the PDF saved from the profile: pasted text or
  // other file types would let a candidate submit their own CV as "LinkedIn".
  if (options.allowExistingEvidence && (!hasFile || !file.name.toLowerCase().endsWith('.pdf'))) {
    return errorJson('Upload the PDF saved from your LinkedIn profile.', 422);
  }

  const outgoing = new FormData();
  if (hasFile) {
    const name = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
      return errorJson('Use a PDF, DOCX or TXT file.', 422);
    }
    if (file.size === 0) return errorJson('The file is empty.', 422);
    if (file.size > UPLOAD_MAX_BYTES) return errorJson('The file is larger than 5 MB.', 422);
    outgoing.append('file', file, file.name);
  } else {
    const trimmed = (text as string).trim();
    if (trimmed.length < 1 || trimmed.length > CV_TEXT_MAX_CHARS) {
      return errorJson('Pasted text must be between 1 and 40,000 characters.', 422);
    }
    outgoing.append('text', trimmed);
  }

  if (options.allowExistingEvidence) {
    const existing = form.get('existingEvidence');
    if (typeof existing === 'string' && existing.length > 0) {
      if (existing.length > MAX_EXISTING_EVIDENCE_CHARS) return errorJson('Too much existing evidence was sent.', 422);
      try {
        if (!Array.isArray(JSON.parse(existing))) throw new Error('not an array');
      } catch {
        return errorJson('Existing evidence must be a list of items.', 422);
      }
      outgoing.append('existingEvidence', existing);
    }
  }

  return forwardToBackend(
    request,
    backendPath,
    { method: 'POST', body: outgoing },
    AI_TIMEOUT_MS,
    'Your file could not be processed. Please try again.',
  );
}
