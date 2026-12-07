import 'server-only';

import { AI_TIMEOUT_MS, FAST_TIMEOUT_MS, MAX_JSON_BYTES } from './backend';

/**
 * Every FastAPI endpoint the catch-all proxy (`app/api/[...path]/route.ts`) may reach.
 * Anything not listed here gets a 404 from Next without touching the backend.
 *
 * Endpoints with their own explicit route are NOT listed (Next matches the explicit
 * route first, so they never reach the catch-all):
 *   /api/roles, /api/analyze, /api/score, /api/plan, /api/tracks, /api/analyze-readiness,
 *   /api/evidence/cv, /api/evidence/linkedin-pdf, /api/interview/*.
 *
 * Deliberately absent: POST /api/badges/{id}/revoke and every market-signal operator
 * endpoint (/api/market-signals, /api/requirement-proposals/*). They need
 * X-Bridge-Admin-Secret and have no browser route at all; the operator uses
 * scripts/market_admin.py against FastAPI directly.
 *
 * To add an endpoint: add one line below (method, path pattern, timeout, body kind,
 * allowed query params), add a function to `src/lib/api/client.ts`, run `npm run gen:api`.
 */

export type Method = 'GET' | 'POST' | 'DELETE';
export type BodyKind = 'none' | 'json';

export type Endpoint = {
  method: Method;
  /** Path after /api/, segments split by '/'. `:id` matches one safe id segment. */
  pattern: string;
  timeoutMs: number;
  body: BodyKind;
  /** Query parameters forwarded as-is (validated); every other parameter is dropped. */
  query?: readonly string[];
  /** Fallback message when FastAPI's own `detail` is not usable. */
  fallback: string;
};

// AI and GitHub endpoints wait on a slow external service, so they get AI_TIMEOUT_MS.
// Code-only endpoints get FAST_TIMEOUT_MS.
const AI = AI_TIMEOUT_MS;
const GH = AI_TIMEOUT_MS;
const FAST = FAST_TIMEOUT_MS;

export const ENDPOINTS: readonly Endpoint[] = [
  // Auth
  { method: 'GET', pattern: 'me', timeoutMs: FAST, body: 'none', fallback: 'Your account could not be loaded.' },

  // Evidence sources
  { method: 'POST', pattern: 'evidence/github', timeoutMs: GH, body: 'json', fallback: 'GitHub could not be checked. Please try again.' },
  { method: 'POST', pattern: 'evidence/github-repo', timeoutMs: GH, body: 'json', fallback: 'The repository could not be checked. Please try again.' },
  { method: 'POST', pattern: 'evidence/missing-from-cv', timeoutMs: FAST, body: 'json', fallback: 'Suggestions could not be loaded. Please try again.' },

  // Roles, decode, progression
  { method: 'POST', pattern: 'opportunities/decode', timeoutMs: AI, body: 'json', fallback: 'The posting could not be read. Please try again.' },
  { method: 'GET', pattern: 'opportunities', timeoutMs: FAST, body: 'none', query: ['lens', 'targetRoleId'], fallback: 'Roles could not be loaded. Please try again.' },
  { method: 'POST', pattern: 'opportunities', timeoutMs: FAST, body: 'json', fallback: 'Roles could not be loaded. Please try again.' },
  { method: 'POST', pattern: 'progression', timeoutMs: FAST, body: 'json', fallback: 'Progression could not be loaded. Please try again.' },
  // Public "what changed and why" list. The market-signal operator endpoints are never listed.
  { method: 'GET', pattern: 'roles/:id/requirement-sets', timeoutMs: FAST, body: 'none', fallback: 'Requirement updates could not be loaded. Please try again.' },
  // Market skills (code only; never changes Readiness or Fit).
  { method: 'GET', pattern: 'skills/map', timeoutMs: FAST, body: 'none', fallback: 'The skills map could not be loaded. Please try again.' },
  { method: 'POST', pattern: 'skills/profile', timeoutMs: FAST, body: 'json', fallback: 'Your skills could not be mapped. Please try again.' },
  { method: 'POST', pattern: 'progression/market-plan', timeoutMs: FAST, body: 'json', fallback: 'The market plan could not be loaded. Please try again.' },
  // Progression coach: a fixed learning guide from the market map (code only, never a score).
  { method: 'GET', pattern: 'coach', timeoutMs: FAST, body: 'none', fallback: 'The coach guide could not be loaded.' },

  // Plan, pre-check, mentors, review queue
  { method: 'POST', pattern: 'plan/precheck', timeoutMs: GH, body: 'json', fallback: 'The pre-check could not run. Please try again.' },
  { method: 'GET', pattern: 'mentors', timeoutMs: FAST, body: 'none', fallback: 'Mentors could not be loaded. Please try again.' },
  { method: 'POST', pattern: 'mentors/match', timeoutMs: FAST, body: 'json', fallback: 'Mentor matching could not be completed. Please try again.' },
  { method: 'POST', pattern: 'review-requests', timeoutMs: FAST, body: 'json', fallback: 'The review request could not be sent. Please try again.' },
  { method: 'GET', pattern: 'review-requests', timeoutMs: FAST, body: 'none', fallback: 'Review requests could not be loaded. Please try again.' },
  { method: 'DELETE', pattern: 'review-requests/:id', timeoutMs: FAST, body: 'none', query: ['purge'], fallback: 'The review request could not be changed. Please try again.' },
  { method: 'GET', pattern: 'mentor/queue', timeoutMs: FAST, body: 'none', fallback: 'The review queue could not be loaded. Please try again.' },
  { method: 'POST', pattern: 'mentor/queue/:id/claim', timeoutMs: FAST, body: 'none', fallback: 'The request could not be claimed. Please try again.' },
  { method: 'POST', pattern: 'mentor/queue/:id/decline', timeoutMs: FAST, body: 'json', fallback: 'The request could not be declined. Please try again.' },
  { method: 'POST', pattern: 'mentor-review', timeoutMs: FAST, body: 'json', fallback: 'The review could not be saved. Please try again.' },

  // Save and share
  { method: 'POST', pattern: 'analyses', timeoutMs: FAST, body: 'json', fallback: 'The analysis could not be saved. Please try again.' },
  { method: 'GET', pattern: 'analyses', timeoutMs: FAST, body: 'none', fallback: 'Saved analyses could not be loaded. Please try again.' },
  { method: 'GET', pattern: 'analyses/:id', timeoutMs: FAST, body: 'none', fallback: 'The analysis could not be loaded. Please try again.' },
  { method: 'DELETE', pattern: 'analyses/:id', timeoutMs: FAST, body: 'none', fallback: 'The analysis could not be deleted. Please try again.' },
  { method: 'POST', pattern: 'shares', timeoutMs: FAST, body: 'json', fallback: 'The share could not be created. Please try again.' },
  { method: 'GET', pattern: 'shares', timeoutMs: FAST, body: 'none', fallback: 'Shares could not be loaded. Please try again.' },
  { method: 'DELETE', pattern: 'shares/:id', timeoutMs: FAST, body: 'none', fallback: 'The share could not be revoked. Please try again.' },
  { method: 'GET', pattern: 'shared-with-me', timeoutMs: FAST, body: 'none', fallback: 'Shared analyses could not be loaded. Please try again.' },
  { method: 'GET', pattern: 'shared-with-me/:id/analyses', timeoutMs: FAST, body: 'none', fallback: 'Shared analyses could not be loaded. Please try again.' },

  // Badges (no revoke)
  { method: 'POST', pattern: 'badges/issue', timeoutMs: FAST, body: 'json', fallback: 'The badge could not be issued. Please try again.' },
  { method: 'GET', pattern: 'badges/:id', timeoutMs: FAST, body: 'none', fallback: 'The badge could not be loaded. Please try again.' },
  { method: 'POST', pattern: 'badges/:id/visibility', timeoutMs: FAST, body: 'json', fallback: 'The badge could not be changed. Please try again.' },
];

/** One path segment that stands for an id (UUIDs and slugs). FastAPI validates the exact format. */
const ID_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Query values: short, printable, no separators that could smuggle another parameter. */
const QUERY_VALUE = /^[A-Za-z0-9._:-]{1,128}$/;

export const JSON_LIMIT_BYTES = MAX_JSON_BYTES;

function matches(pattern: string, segments: readonly string[]): boolean {
  const parts = pattern.split('/');
  if (parts.length !== segments.length) return false;
  return parts.every((part, index) => (part === ':id' ? ID_SEGMENT.test(segments[index]) : part === segments[index]));
}

export type Resolved =
  | { kind: 'ok'; endpoint: Endpoint; backendPath: string }
  | { kind: 'not_found' }
  | { kind: 'method_not_allowed'; allow: Method[] };

/** Resolves the catch-all segments and query to an allowlisted backend path, or says why not. */
export function resolveEndpoint(method: string, segments: readonly string[], search: URLSearchParams): Resolved {
  const candidates = ENDPOINTS.filter((endpoint) => matches(endpoint.pattern, segments));
  if (candidates.length === 0) return { kind: 'not_found' };
  const endpoint = candidates.find((candidate) => candidate.method === method);
  if (!endpoint) return { kind: 'method_not_allowed', allow: candidates.map((candidate) => candidate.method) };

  const query = new URLSearchParams();
  for (const name of endpoint.query ?? []) {
    const value = search.get(name);
    if (value !== null && QUERY_VALUE.test(value)) query.set(name, value);
  }
  const qs = query.toString();
  // Segments were validated against literal parts or ID_SEGMENT, so no encoding is needed.
  return { kind: 'ok', endpoint, backendPath: `/api/${segments.join('/')}${qs ? `?${qs}` : ''}` };
}
