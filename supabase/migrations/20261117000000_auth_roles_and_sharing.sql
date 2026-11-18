-- BRIDGE: profiles, saved analyses and learner-controlled sharing.
-- See PROJECT_BRIEF.md "Auth contract".
--
-- Roles (learner / mentor / company) live in auth.users.raw_app_meta_data.bridge_role,
-- which only the service role can change. They are NOT stored in these tables, so a
-- user can never promote themselves by editing a row.
--
-- Privacy (AGENTS.md section 8, Egypt Law 151/2020): a mentor or company sees a
-- learner's analyses only while the learner has an active share with them.
-- Deleting the auth user deletes all of their rows (on delete cascade).

-- --------------------------------------------------------------------- profiles
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: owner reads" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: owner creates" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles: owner updates" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- ----------------------------------------------------------------------- shares
-- A learner grants one mentor or company account read access to their analyses.
-- The learner can create a share and revoke it (set revoked_at); nothing else.
create table public.shares (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  check (learner_id <> viewer_id),
  unique (learner_id, viewer_id)
);

create index shares_viewer_active on public.shares (viewer_id) where revoked_at is null;

alter table public.shares enable row level security;

create policy "shares: learner manages own" on public.shares
  for all to authenticated
  using ((select auth.uid()) = learner_id)
  with check ((select auth.uid()) = learner_id);
create policy "shares: viewer sees active shares to them" on public.shares
  for select to authenticated
  using ((select auth.uid()) = viewer_id and revoked_at is null);

-- Learners may only change revoked_at on an existing share.
revoke update on public.shares from authenticated;
grant update (revoked_at) on public.shares to authenticated;

-- --------------------------------------------------------------------- analyses
-- Saved results of POST /api/analyze. Only the backend (service role) inserts rows,
-- after code has computed the views. Users get no insert or update policy, so a
-- browser cannot write a forged score that a company would then see.
create table public.analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id text not null,
  requirement_version integer not null,
  views jsonb not null,
  created_at timestamptz not null default now()
);

create index analyses_user_created on public.analyses (user_id, created_at desc);

alter table public.analyses enable row level security;

create policy "analyses: owner reads" on public.analyses
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "analyses: owner deletes" on public.analyses
  for delete to authenticated using ((select auth.uid()) = user_id);
create policy "analyses: shared viewer reads" on public.analyses
  for select to authenticated using (
    exists (
      select 1 from public.shares s
      where s.learner_id = analyses.user_id
        and s.viewer_id = (select auth.uid())
        and s.revoked_at is null
    )
  );
-- No insert or update policy for users: the backend writes, a saved analysis is never edited.
revoke insert, update on public.analyses from authenticated;

-- Anonymous (signed-out) visitors get nothing from these tables.
revoke all on public.profiles, public.shares, public.analyses from anon;
