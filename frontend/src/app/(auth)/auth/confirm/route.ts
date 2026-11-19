import type { EmailOtpType } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

import { createSupabaseServerClient } from '../../../../lib/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OTP_TYPES = new Set<EmailOtpType>(['signup', 'email', 'invite', 'magiclink', 'recovery', 'email_change']);

/**
 * Target of the Supabase confirmation email (emailRedirectTo in lib/auth/session.ts).
 * Handles both link styles: `?code=` (PKCE, the @supabase/ssr default) and
 * `?token_hash=&type=` (custom email template). Sets the session cookies, then
 * redirects to a fixed same-origin page; no redirect target is taken from the URL.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const failed = NextResponse.redirect(new URL('/sign-in?notice=confirm_failed', url.origin));

  const supabase = await createSupabaseServerClient();
  if (!supabase) return failed;
  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL('/', url.origin));
    } else if (tokenHash && type && OTP_TYPES.has(type)) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
      if (!error) return NextResponse.redirect(new URL('/', url.origin));
    }
  } catch {
    // Fall through to the failure page.
  }
  return failed;
}
