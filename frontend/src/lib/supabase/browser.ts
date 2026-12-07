"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabasePublicConfig } from "./config";

// One Supabase client per browser tab. @supabase/ssr keeps the session in cookies,
// so the Next.js proxy routes can read it too and forward the access token to FastAPI.
// Returns null when the public Supabase settings are missing: sign-in is then
// unavailable and the anonymous flow keeps working.

let client: SupabaseClient | null | undefined;

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (client !== undefined) return client;
  const config = supabasePublicConfig();
  client = config ? createBrowserClient(config.url, config.publishableKey) : null;
  return client;
}

/** The current access token, refreshed by supabase-js when needed; null when signed out. */
export async function getBrowserAccessToken(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}
