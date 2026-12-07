import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { supabasePublicConfig } from '../supabase/config';

// Server side of sign-in. The proxy needs only the signed-in user's Supabase
// access token, to forward it to FastAPI as `Authorization: Bearer <token>`.
// FastAPI verifies the token (signature, issuer, audience, expiry) and reads the
// role from app_metadata; nothing here decides who the user is or what they may do.

const BEARER = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,4096})$/;

/** Creates a Supabase server client bound to this request's cookies (Route Handlers only). */
export async function createSupabaseServerClient() {
  const config = supabasePublicConfig();
  if (!config) return null;
  const cookieStore = await cookies();
  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        // Route Handlers may set cookies; a refreshed session is written back here.
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a context that cannot set cookies; the browser client refreshes instead.
        }
      },
    },
  });
}

/**
 * The access token to forward, or null when signed out.
 * 1. An `Authorization: Bearer` header the browser client attached (the typed client does this).
 * 2. Otherwise the session in the Supabase auth cookies (screens using bridgeClient.ts).
 * The token is never logged, and a failure here just means "signed out".
 */
export async function getAccessToken(request: Request): Promise<string | null> {
  const header = request.headers.get('authorization');
  if (header) {
    const match = BEARER.exec(header.trim());
    if (match) return match[1];
  }
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}
