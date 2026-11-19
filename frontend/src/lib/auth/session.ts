"use client";

import { useEffect, useSyncExternalStore } from "react";

import { getMe, type ApiError } from "../api/client";
import { getSupabaseBrowserClient } from "../supabase/browser";

/**
 * Sign-in state for the browser.
 *
 * useSession(): is someone signed in (from the Supabase session in this browser).
 * useRole() / getRole(): what they are, ONLY from GET /api/me. FastAPI reads the role
 * from the token's app_metadata; user_metadata and anything on the client are never
 * used for a role. Signed-out visitors keep the full anonymous flow.
 */

export type Role = "learner" | "mentor" | "company";
export type SessionUser = { id: string; email: string | null };
export type SessionState =
  | { status: "loading"; user: null }
  | { status: "signed-in"; user: SessionUser }
  | { status: "signed-out"; user: null }
  | { status: "unavailable"; user: null }; // Supabase settings missing: sign-in is off

export type RoleState =
  | { status: "loading"; role: null }
  | { status: "ready"; role: Role }
  | { status: "signed-out"; role: null }
  | { status: "error"; role: null; error: ApiError };

// ---- Session store -------------------------------------------------------------------

const LOADING: SessionState = { status: "loading", user: null };
let session: SessionState = LOADING;
let started = false;
const sessionListeners = new Set<() => void>();

function setSession(next: SessionState) {
  const same = next.status === session.status && next.user?.id === session.user?.id && next.user?.email === session.user?.email;
  if (same) return;
  session = next;
  sessionListeners.forEach((listener) => listener());
}

function toState(user: { id: string; email?: string | null } | null | undefined): SessionState {
  return user ? { status: "signed-in", user: { id: user.id, email: user.email ?? null } } : { status: "signed-out", user: null };
}

function start() {
  if (started) return;
  started = true;
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    setSession({ status: "unavailable", user: null });
    return;
  }
  supabase.auth.onAuthStateChange((_event, current) => {
    roleCache.clear();
    setSession(toState(current?.user));
  });
  supabase.auth
    .getSession()
    .then(({ data }) => setSession(toState(data.session?.user)))
    .catch(() => setSession({ status: "signed-out", user: null }));
}

function subscribeSession(listener: () => void) {
  sessionListeners.add(listener);
  start();
  return () => {
    sessionListeners.delete(listener);
  };
}

/** The current sign-in state. Renders "loading" on the server and on first paint. */
export function useSession(): SessionState {
  return useSyncExternalStore(subscribeSession, () => session, () => LOADING);
}

// ---- Role (from /api/me only) --------------------------------------------------------

const roleCache = new Map<string, Promise<RoleState>>();
const roleStates = new Map<string, RoleState>();
const roleListeners = new Set<() => void>();
const ROLE_LOADING: RoleState = { status: "loading", role: null };
const ROLE_SIGNED_OUT: RoleState = { status: "signed-out", role: null };

/** Asks FastAPI (through /api/me) for the signed-in user's role. One request per user per page load. */
export function getRole(userId?: string): Promise<RoleState> {
  const key = userId ?? session.user?.id ?? "anonymous";
  const cached = roleCache.get(key);
  if (cached) return cached;
  const pending = getMe().then((result): RoleState => {
    if (result.data) return { status: "ready", role: result.data.role };
    if (result.error.status === 401) return ROLE_SIGNED_OUT;
    return { status: "error", role: null, error: result.error };
  });
  roleCache.set(key, pending);
  pending.then((state) => {
    // Errors are not cached, so a later render can try again.
    if (state.status === "error") roleCache.delete(key);
    roleStates.set(key, state);
    roleListeners.forEach((listener) => listener());
  });
  return pending;
}

function subscribeRole(listener: () => void) {
  roleListeners.add(listener);
  return () => {
    roleListeners.delete(listener);
  };
}

/** The signed-in user's role from /api/me, re-fetched when the user changes. */
export function useRole(): RoleState {
  const current = useSession();
  const userId = current.status === "signed-in" ? current.user.id : null;
  const state = useSyncExternalStore(
    subscribeRole,
    () => (userId ? roleStates.get(userId) ?? ROLE_LOADING : null),
    () => null,
  );
  useEffect(() => {
    if (userId) void getRole(userId);
  }, [userId]);
  if (current.status === "loading") return ROLE_LOADING;
  if (!userId) return ROLE_SIGNED_OUT;
  return state ?? ROLE_LOADING;
}

// ---- Actions -------------------------------------------------------------------------

export type AuthResult = { ok: true; needsConfirmation: boolean } | { ok: false; message: string };

const UNAVAILABLE = "Sign-in is not available right now.";

/** Supabase error messages are shown only for known cases; the rest get a fixed message. */
function messageFor(error: { code?: string; message?: string; status?: number }): string {
  const code = error.code ?? "";
  if (code === "invalid_credentials") return "Email or password is incorrect.";
  if (code === "email_not_confirmed") return "Confirm your email first, then sign in.";
  if (code === "user_already_exists" || code === "email_exists") return "An account with this email already exists. Sign in instead.";
  if (code === "weak_password") return "Choose a stronger password (at least 8 characters).";
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || error.status === 429) {
    return "Too many attempts. Please wait a minute and try again.";
  }
  if (code === "signup_disabled") return "New accounts are not open yet.";
  if (code === "validation_failed" || code === "email_address_invalid") return "Check the email address and try again.";
  return "Something went wrong. Please try again.";
}

export async function signInWithPassword(email: string, password: string): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { ok: false, message: messageFor(error) };
    return { ok: true, needsConfirmation: false };
  } catch {
    return { ok: false, message: "Could not reach sign-in. Check your connection and try again." };
  }
}

/** Signs up. When the project requires email confirmation, no session starts until the link is opened. */
export async function signUpWithPassword(email: string, password: string): Promise<AuthResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return { ok: false, message: UNAVAILABLE };
  try {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm` },
    });
    if (error) return { ok: false, message: messageFor(error) };
    return { ok: true, needsConfirmation: !data.session };
  } catch {
    return { ok: false, message: "Could not reach sign-in. Check your connection and try again." };
  }
}

export async function signOut(): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  roleCache.clear();
  roleStates.clear();
  if (!supabase) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // The local session is cleared even when the network call fails.
  }
  setSession({ status: "signed-out", user: null });
}
