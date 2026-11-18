// Typed browser client for the Day 1 contract. Calls only same-origin /api/* routes.
// Evidence items and links are passed back exactly as the server returned them;
// the only field the UI ever changes is EvidenceItem.userApproved.

import type {
  AnalyzeRequest,
  AnalyzeResponse,
  EvidenceExtractionResponse,
  EvidenceItem,
  RolesResponse,
  ScoreRequest,
  ScoreResponse,
} from './contract';
import { CV_TEXT_MAX_CHARS, UPLOAD_MAX_BYTES } from './contract';

export class BridgeApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'BridgeApiError';
    this.status = status;
  }
}

const GENERIC = 'Something went wrong. Please try again.';
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt'];

function detailFrom(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null && 'detail' in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === 'string' && detail.length > 0 && detail.length <= 300) return detail;
  }
  return fallback;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isExtraction(value: unknown): value is EvidenceExtractionResponse {
  return isObject(value) && isObject(value.profileDraft) && Array.isArray(value.evidence) &&
    typeof value.droppedClaims === 'number';
}

function isRoles(value: unknown): value is RolesResponse {
  return isObject(value) && Array.isArray(value.roles) && typeof value.fixtures === 'boolean';
}

function isViews(value: unknown): boolean {
  return isObject(value) && isObject(value.fit) && isObject(value.readiness) &&
    typeof (value.fit as Record<string, unknown>).score === 'number' &&
    typeof (value.readiness as Record<string, unknown>).score === 'number' &&
    Array.isArray(value.criteria) && Array.isArray(value.eligibility) &&
    typeof value.disclaimer === 'string';
}

function isAnalyze(value: unknown): value is AnalyzeResponse {
  return isObject(value) && isObject(value.role) && Array.isArray(value.links) &&
    isViews(value.views) && isObject(value.ruleVersions);
}

function isScore(value: unknown): value is ScoreResponse {
  return isObject(value) && isViews(value.views) && isObject(value.baseline) &&
    typeof value.whatIfApplied === 'boolean';
}

async function requestJson<T>(
  path: string,
  init: RequestInit,
  guard: (value: unknown) => value is T,
  fallback: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, cache: 'no-store' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new BridgeApiError('Could not reach BRIDGE. Check your connection and try again.', 0);
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new BridgeApiError(detailFrom(payload, fallback), response.status);
  if (!guard(payload)) throw new BridgeApiError('BRIDGE returned an unexpected response. Please try again.', 502);
  return payload;
}

/** Client-side pre-check so users get instant feedback; the server checks again. */
export function checkUploadFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) return 'Use a PDF, DOCX or TXT file.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > UPLOAD_MAX_BYTES) return 'This file is larger than 5 MB.';
  return null;
}

export function checkCvText(text: string): string | null {
  const length = text.trim().length;
  if (length === 0) return 'Paste your CV text first.';
  if (length > CV_TEXT_MAX_CHARS) return 'CV text must be 40,000 characters or fewer.';
  return null;
}

export type UploadInput =
  | { kind: 'file'; file: File }
  | { kind: 'text'; text: string };

export type UploadProgress = { phase: 'uploading'; fraction: number } | { phase: 'processing' };

/** Multipart upload with progress (XMLHttpRequest exposes upload progress; fetch does not). */
function uploadEvidence(
  path: string,
  input: UploadInput,
  extraFields: Record<string, string>,
  onProgress?: (progress: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<EvidenceExtractionResponse> {
  const form = new FormData();
  if (input.kind === 'file') form.append('file', input.file, input.file.name);
  else form.append('text', input.text.trim());
  for (const [key, value] of Object.entries(extraFields)) form.append(key, value);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.responseType = 'text';
    xhr.timeout = 70_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.({ phase: 'uploading', fraction: event.loaded / event.total });
    };
    xhr.upload.onload = () => onProgress?.({ phase: 'processing' });
    xhr.onload = () => {
      let payload: unknown = null;
      try { payload = JSON.parse(xhr.responseText); } catch { /* handled below */ }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new BridgeApiError(detailFrom(payload, 'Your file could not be processed. Please try again.'), xhr.status));
      } else if (!isExtraction(payload)) {
        reject(new BridgeApiError('BRIDGE returned an unexpected response. Please try again.', 502));
      } else {
        resolve(payload);
      }
    };
    xhr.onerror = () => reject(new BridgeApiError('Could not reach BRIDGE. Check your connection and try again.', 0));
    xhr.ontimeout = () => reject(new BridgeApiError('This took too long. Please try again.', 504));
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    onProgress?.({ phase: 'uploading', fraction: 0 });
    xhr.send(form);
  });
}

export function extractCvEvidence(input: UploadInput, onProgress?: (p: UploadProgress) => void, signal?: AbortSignal) {
  return uploadEvidence('/api/evidence/cv', input, {}, onProgress, signal);
}

export function extractLinkedInEvidence(
  file: File,
  existingEvidence: readonly EvidenceItem[],
  onProgress?: (p: UploadProgress) => void,
  signal?: AbortSignal,
) {
  return uploadEvidence(
    '/api/evidence/linkedin-pdf',
    { kind: 'file', file },
    { existingEvidence: JSON.stringify(existingEvidence) },
    onProgress,
    signal,
  );
}

export function fetchRoles(signal?: AbortSignal): Promise<RolesResponse> {
  return requestJson('/api/roles', { method: 'GET', signal }, isRoles, 'Roles could not be loaded. Please try again.');
}

export function analyzeRole(body: AnalyzeRequest, signal?: AbortSignal): Promise<AnalyzeResponse> {
  return requestJson('/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }, isAnalyze, 'The report could not be prepared. Please try again.');
}

export function scoreWhatIf(body: ScoreRequest, signal?: AbortSignal): Promise<ScoreResponse> {
  return requestJson('/api/score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }, isScore, GENERIC);
}

/** The only mutation the UI may apply to an evidence item. */
export function withApproval(item: EvidenceItem, userApproved: boolean): EvidenceItem {
  return { ...item, userApproved };
}
