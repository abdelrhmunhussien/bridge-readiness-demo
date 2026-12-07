// Public Supabase settings. Both values are public by design (the publishable key is
// meant for browsers; row-level security and FastAPI's token checks protect data).
// Never add a secret (service-role key, JWT secret, proxy secret) to a NEXT_PUBLIC_ variable.
// The literal `process.env.NEXT_PUBLIC_*` references are required: Next inlines them at build time.

export type SupabasePublicConfig = { url: string; publishableKey: string };

export function supabasePublicConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}
