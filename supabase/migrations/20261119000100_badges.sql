-- BRIDGE: pilot badges (AGENTS.md section 7, "BRIDGE badges").
-- See PROJECT_BRIEF.md "Storage and sharing contract". Shape matches the trust
-- agent's BadgeStore: id, holder, type, scope, notCovered, evidenceIds, reviewer,
-- rubricVersion, issuedOn, expiresOn, status, revokedReason, visibility, pilot.
--
-- Eligibility (only Verified or Demonstrated evidence) is decided by code in the
-- backend, which writes with the service role. Users never write this table, so a
-- holder cannot issue, extend or un-revoke their own badge.
-- Privacy: private by default; the holder chooses to make a badge public.
-- Deleting the auth user deletes their badges (on delete cascade).

create table public.badges (
  id text primary key default gen_random_uuid()::text check (char_length(id) between 1 and 64),
  holder_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (char_length(type) between 1 and 64),
  scope text not null check (char_length(scope) between 1 and 1000),
  not_covered text not null default '' check (char_length(not_covered) <= 1000),
  evidence_ids text[] not null check (cardinality(evidence_ids) between 1 and 200),
  reviewer text not null check (char_length(reviewer) between 1 and 200),
  rubric_version text not null check (char_length(rubric_version) between 1 and 64),
  issued_on date not null,
  expires_on date not null,
  status text not null default 'active' check (status in ('active', 'renewal_due', 'revoked')),
  revoked_reason text check (char_length(revoked_reason) <= 1000),
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  pilot boolean not null default true check (pilot),
  created_at timestamptz not null default now(),
  check (expires_on > issued_on),
  check (status <> 'revoked' or revoked_reason is not null)
);

create index badges_holder on public.badges (holder_id);

alter table public.badges enable row level security;

create policy "badges: holder reads own" on public.badges
  for select to authenticated using ((select auth.uid()) = holder_id);
create policy "badges: anyone reads public" on public.badges
  for select to anon, authenticated using (visibility = 'public');

-- No insert, update or delete policy for users: only the service role writes.
revoke insert, update, delete, truncate on public.badges from anon, authenticated;
