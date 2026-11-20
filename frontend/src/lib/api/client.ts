"use client";

/**
 * Typed browser client for every BRIDGE endpoint in FRONTEND_HANDOFF.md.
 *
 * - Calls only same-origin `/api/*` routes (the Next.js proxy); never FastAPI directly.
 * - Attaches `Authorization: Bearer <Supabase access token>` when signed in.
 * - Never throws for HTTP errors: every call resolves to `{ data }` or `{ error }`,
 *   where `error.detail` is the API's own message, safe to show as-is, and
 *   `error.retryAfter` is the seconds from a 429/503 Retry-After header.
 * - Types come from `schema.ts`, generated from docs/openapi.json (`npm run gen:api`).
 *
 * Evidence items and links carry a `signature`: send them back exactly as received.
 * The only field the UI may change on an evidence item is `userApproved`.
 */

import { getBrowserAccessToken } from "../supabase/browser";
import type { components, paths } from "./schema";

export type Schemas = components["schemas"];

export type ApiError = { status: number; detail: string; retryAfter?: number };
export type ApiResult<T> = { data: T; error?: undefined } | { data?: undefined; error: ApiError };
export type CallOptions = { signal?: AbortSignal };

// ---- Types derived from the OpenAPI schema -------------------------------------------

type Method = "get" | "post" | "delete";
type Operation<P extends keyof paths, M extends Method> = NonNullable<paths[P][M]>;

/** JSON request body of an endpoint. */
export type RequestBody<P extends keyof paths, M extends Method> =
  Operation<P, M> extends { requestBody?: { content: { "application/json": infer B } } } ? B : never;

/** Successful (200/201) JSON response of an endpoint; `null` for 204. */
export type ResponseBody<P extends keyof paths, M extends Method> =
  Operation<P, M> extends { responses: infer R }
    ? R extends { 200: { content: { "application/json": infer D } } } ? D
      : R extends { 201: { content: { "application/json": infer D } } } ? D
        : null
    : never;

/** Query parameters of an endpoint. */
export type QueryParams<P extends keyof paths, M extends Method> =
  Operation<P, M> extends { parameters: { query?: infer Q } } ? NonNullable<Q> : never;

// ---- Core request --------------------------------------------------------------------

const NETWORK_ERROR = "Could not reach BRIDGE. Check your connection and try again.";
const UNREADABLE = "BRIDGE returned an unreadable response. Please try again.";
const GENERIC = "Something went wrong. Please try again.";

function detailOf(payload: unknown): string {
  if (typeof payload === "object" && payload !== null && "detail" in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === "string" && detail.length > 0 && detail.length <= 300) return detail;
  }
  return GENERIC;
}

function retryAfterOf(response: Response): number | undefined {
  const value = Number(response.headers.get("retry-after") ?? "");
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

type Body = { json: unknown } | { form: FormData } | undefined;

async function request<T>(method: "GET" | "POST" | "DELETE", path: string, body: Body, options?: CallOptions): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = await getBrowserAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body && "json" in body && body.json !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body.json);
  } else if (body && "form" in body) {
    payload = body.form; // the browser sets the multipart boundary
  }

  let response: Response;
  try {
    response = await fetch(path, { method, headers, body: payload, cache: "no-store", signal: options?.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { error: { status: 0, detail: NETWORK_ERROR } };
  }

  if (response.status === 204) return { data: null as T };
  const json: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const retryAfter = retryAfterOf(response);
    return { error: { status: response.status, detail: detailOf(json), ...(retryAfter ? { retryAfter } : {}) } };
  }
  if (json === undefined) return { error: { status: 502, detail: UNREADABLE } };
  return { data: json as T };
}

const get = <T>(path: string, options?: CallOptions) => request<T>("GET", path, undefined, options);
const post = <T>(path: string, json: unknown, options?: CallOptions) => request<T>("POST", path, { json }, options);
const postForm = <T>(path: string, form: FormData, options?: CallOptions) => request<T>("POST", path, { form }, options);
const del = <T>(path: string, options?: CallOptions) => request<T>("DELETE", path, undefined, options);

const seg = (value: string) => encodeURIComponent(value);

function withQuery(path: string, query: Record<string, string | number | boolean | null | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

// ---- Auth ----------------------------------------------------------------------------

/** GET /api/me: the signed-in user's id and role (from app_metadata, decided by FastAPI). 401 when signed out. */
export const getMe = (o?: CallOptions) => get<ResponseBody<"/api/me", "get">>("/api/me", o);

// ---- Evidence ------------------------------------------------------------------------

/** POST /api/evidence/cv (multipart: `file` or `text`). AI. For upload progress use bridgeClient.extractCvEvidence. */
export const extractCv = (form: FormData, o?: CallOptions) =>
  postForm<ResponseBody<"/api/evidence/cv", "post">>("/api/evidence/cv", form, o);

/** POST /api/evidence/linkedin-pdf (multipart: `file` PDF, optional `existingEvidence` JSON). AI. */
export const extractLinkedInPdf = (form: FormData, o?: CallOptions) =>
  postForm<ResponseBody<"/api/evidence/linkedin-pdf", "post">>("/api/evidence/linkedin-pdf", form, o);

/** POST /api/evidence/github `{ username }`. GitHub-limited. */
export const githubEvidence = (body: RequestBody<"/api/evidence/github", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/evidence/github", "post">>("/api/evidence/github", body, o);

/** POST /api/evidence/github-repo `{ repoUrl, username }` (username is required). GitHub-limited. */
export const githubRepoEvidence = (body: RequestBody<"/api/evidence/github-repo", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/evidence/github-repo", "post">>("/api/evidence/github-repo", body, o);

/** POST /api/evidence/missing-from-cv `{ evidence }`. */
export const missingFromCv = (body: RequestBody<"/api/evidence/missing-from-cv", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/evidence/missing-from-cv", "post">>("/api/evidence/missing-from-cv", body, o);

// ---- Roles, analysis, what-if, decode ------------------------------------------------

/** GET /api/roles. */
export const listRoles = (o?: CallOptions) => get<ResponseBody<"/api/roles", "get">>("/api/roles", o);

/** GET /api/roles/{roleId}/requirement-sets: public versions and "what changed and why" (code only). */
export const getRequirementSets = (roleId: string, o?: CallOptions) =>
  get<ResponseBody<"/api/roles/{role_id}/requirement-sets", "get">>(`/api/roles/${seg(roleId)}/requirement-sets`, o);

/** POST /api/analyze. AI. */
export const analyze = (body: RequestBody<"/api/analyze", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/analyze", "post">>("/api/analyze", body, o);

/** POST /api/score (what-if; code only). */
export const score = (body: RequestBody<"/api/score", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/score", "post">>("/api/score", body, o);

/** POST /api/opportunities/decode `{ text }`. AI. Result is always an unverified draft. */
export const decodePosting = (body: RequestBody<"/api/opportunities/decode", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/opportunities/decode", "post">>("/api/opportunities/decode", body, o);

// ---- Progression and top opportunities -----------------------------------------------

/** GET /api/opportunities?lens=goal&targetRoleId= */
export const getOpportunities = (query: QueryParams<"/api/opportunities", "get">, o?: CallOptions) =>
  get<ResponseBody<"/api/opportunities", "get">>(withQuery("/api/opportunities", query), o);

/** POST /api/opportunities `{ lens, currentRoleId, evidence, links, targetRoleId? }` */
export const postOpportunities = (body: RequestBody<"/api/opportunities", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/opportunities", "post">>("/api/opportunities", body, o);

/** POST /api/progression `{ currentRoleId, evidence, links, targetRoleId? }` */
export const progression = (body: RequestBody<"/api/progression", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/progression", "post">>("/api/progression", body, o);

// ---- Market skills (code only; never changes Readiness or Fit) -----------------------

/** GET /api/skills/map: skill tracks with live checked-posting counts. Public. */
export const getSkillsMap = (o?: CallOptions) =>
  get<ResponseBody<"/api/skills/map", "get">>("/api/skills/map", o);

/** POST /api/skills/profile `{ evidence }`: the student's evidence mapped onto the skill tracks. */
export const skillsProfile = (body: RequestBody<"/api/skills/profile", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/skills/profile", "post">>("/api/skills/profile", body, o);

/** POST /api/progression/market-plan `{ evidence, targetCategoryId?, targetRoleId?, chosenSkillIds? }` */
export const marketPlan = (body: RequestBody<"/api/progression/market-plan", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/progression/market-plan", "post">>("/api/progression/market-plan", body, o);

/** GET /api/coach: the progression coach guide (core skills, lanes, proof artifacts). Code only, never a score. */
export const getCoach = (o?: CallOptions) => get<ResponseBody<"/api/coach", "get">>("/api/coach", o);

// ---- Interview practice --------------------------------------------------------------

/** GET /api/interview/scenarios */
export const listScenarios = (o?: CallOptions) =>
  get<ResponseBody<"/api/interview/scenarios", "get">>("/api/interview/scenarios", o);

/** GET /api/interview/scenarios/{id} */
export const getScenario = (scenarioId: string, o?: CallOptions) =>
  get<ResponseBody<"/api/interview/scenarios/{scenario_id}", "get">>(`/api/interview/scenarios/${seg(scenarioId)}`, o);

/** GET /api/interview/demo/{weak|strong|arabic} */
export const getInterviewDemo = (kind: "weak" | "strong" | "arabic", o?: CallOptions) =>
  get<ResponseBody<"/api/interview/demo/{kind}", "get">>(`/api/interview/demo/${kind}`, o);

/** POST /api/interview/transcribe (multipart audio). AI. */
export const transcribe = (form: FormData, o?: CallOptions) =>
  postForm<ResponseBody<"/api/interview/transcribe", "post">>("/api/interview/transcribe", form, o);

/** POST /api/interview/analyze. AI. Returns TurnReport with proposed `demonstrated` evidence. */
export const analyzeInterview = (body: RequestBody<"/api/interview/analyze", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/interview/analyze", "post">>("/api/interview/analyze", body, o);

// ---- Plan, pre-check, mentors, review queue ------------------------------------------

/** GET /api/tracks?skills=a,b */
export const getTracks = (skills: readonly string[], o?: CallOptions) =>
  get<ResponseBody<"/api/tracks", "get">>(withQuery("/api/tracks", { skills: skills.join(",") }), o);

/** POST /api/plan */
export const getPlan = (body: RequestBody<"/api/plan", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/plan", "post">>("/api/plan", body, o);

/** POST /api/plan/precheck `{ skill, subSkillId, repoUrl, username, note? }`. GitHub-limited. Not a review. */
export const precheck = (body: RequestBody<"/api/plan/precheck", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/plan/precheck", "post">>("/api/plan/precheck", body, o);

/** GET /api/mentors (no sign-in). */
export const listMentors = (o?: CallOptions) => get<ResponseBody<"/api/mentors", "get">>("/api/mentors", o);

/** POST /api/mentors/match `{ skills?, criterionIds?, roleId?, language?, style?, limit? }` (no sign-in, code only). Top 3 with reasons. */
export const matchMentors = (body: RequestBody<"/api/mentors/match", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/mentors/match", "post">>("/api/mentors/match", body, o);

/** POST /api/review-requests (learner). */
export const createReviewRequest = (body: RequestBody<"/api/review-requests", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/review-requests", "post">>("/api/review-requests", body, o);

/** GET /api/review-requests (learner). */
export const listReviewRequests = (o?: CallOptions) =>
  get<ResponseBody<"/api/review-requests", "get">>("/api/review-requests", o);

/** DELETE /api/review-requests/{id} (learner): withdraw a pending request. */
export const withdrawReviewRequest = (requestId: string, o?: CallOptions) =>
  del<null>(`/api/review-requests/${seg(requestId)}`, o);

/** DELETE /api/review-requests/{id}?purge=true (learner): delete a closed request. */
export const purgeReviewRequest = (requestId: string, o?: CallOptions) =>
  del<null>(`/api/review-requests/${seg(requestId)}?purge=true`, o);

/** GET /api/mentor/queue (mentor only). */
export const getMentorQueue = (o?: CallOptions) =>
  get<ResponseBody<"/api/mentor/queue", "get">>("/api/mentor/queue", o);

/** POST /api/mentor/queue/{id}/claim (mentor only). */
export const claimQueueItem = (requestId: string, o?: CallOptions) =>
  post<ResponseBody<"/api/mentor/queue/{requestId}/claim", "post">>(`/api/mentor/queue/${seg(requestId)}/claim`, undefined, o);

/** POST /api/mentor/queue/{id}/decline `{ reason }` (mentor only). */
export const declineQueueItem = (
  requestId: string,
  body: RequestBody<"/api/mentor/queue/{requestId}/decline", "post">,
  o?: CallOptions,
) => post<null>(`/api/mentor/queue/${seg(requestId)}/decline`, body, o);

/** POST /api/mentor-review (mentor only; optional `requestId`). */
export const submitMentorReview = (body: RequestBody<"/api/mentor-review", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/mentor-review", "post">>("/api/mentor-review", body, o);

// ---- Save and share ------------------------------------------------------------------

/** POST /api/analyses (learner): same body as /api/score minus whatIf; the server recomputes views. */
export const saveAnalysis = (body: RequestBody<"/api/analyses", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/analyses", "post">>("/api/analyses", body, o);

/** GET /api/analyses (learner). */
export const listAnalyses = (o?: CallOptions) => get<ResponseBody<"/api/analyses", "get">>("/api/analyses", o);

/** GET /api/analyses/{id} (learner). */
export const getAnalysis = (analysisId: string, o?: CallOptions) =>
  get<ResponseBody<"/api/analyses/{analysisId}", "get">>(`/api/analyses/${seg(analysisId)}`, o);

/** DELETE /api/analyses/{id} (learner). */
export const deleteAnalysis = (analysisId: string, o?: CallOptions) => del<null>(`/api/analyses/${seg(analysisId)}`, o);

/** POST /api/shares `{ mentorId }` or `{ viewerId }` (learner). */
export const createShare = (body: RequestBody<"/api/shares", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/shares", "post">>("/api/shares", body, o);

/** GET /api/shares (learner). */
export const listShares = (o?: CallOptions) => get<ResponseBody<"/api/shares", "get">>("/api/shares", o);

/** DELETE /api/shares/{id} (learner): revoke at once. */
export const revokeShare = (shareId: string, o?: CallOptions) => del<null>(`/api/shares/${seg(shareId)}`, o);

/** GET /api/shared-with-me (mentor or company). */
export const listSharedWithMe = (o?: CallOptions) =>
  get<ResponseBody<"/api/shared-with-me", "get">>("/api/shared-with-me", o);

/** GET /api/shared-with-me/{shareId}/analyses (mentor or company). */
export const getSharedAnalyses = (shareId: string, o?: CallOptions) =>
  get<ResponseBody<"/api/shared-with-me/{shareId}/analyses", "get">>(`/api/shared-with-me/${seg(shareId)}/analyses`, o);

// ---- Badges (no revoke: that is an operator action with no browser route) -------------

/** POST /api/badges/issue (any signed-in user). */
export const issueBadge = (body: RequestBody<"/api/badges/issue", "post">, o?: CallOptions) =>
  post<ResponseBody<"/api/badges/issue", "post">>("/api/badges/issue", body, o);

/** GET /api/badges/{id}: the holder, or anyone when visibility is `link`. */
export const getBadge = (badgeId: string, o?: CallOptions) =>
  get<ResponseBody<"/api/badges/{badge_id}", "get">>(`/api/badges/${seg(badgeId)}`, o);

/** POST /api/badges/{id}/visibility `{ visibility: "private" | "link" }` (holder). */
export const setBadgeVisibility = (
  badgeId: string,
  body: RequestBody<"/api/badges/{badge_id}/visibility", "post">,
  o?: CallOptions,
) => post<ResponseBody<"/api/badges/{badge_id}/visibility", "post">>(`/api/badges/${seg(badgeId)}/visibility`, body, o);
