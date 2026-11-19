-- BRIDGE: mentor review queue. See PROJECT_BRIEF.md "Mentor review queue contract".
--
-- A learner asks one mentor account to review a track project. The row carries only
-- the preparation packet (AGENTS.md sections 7 and 8): the gap (skill + sub-skill),
-- the project link, a short note and an optional automated pre-check (opaque JSON,
-- never trusted for decisions). No profile fields, CV text or other evidence.
--
-- Who can do what (row-level security, all with (select auth.uid())):
--   learner          reads own rows, creates own pending rows (only toward a mentor
--                    account), moves own pending rows to 'withdrawn', deletes own
--                    closed rows (AGENTS.md section 8).
--   addressed mentor reads rows addressed to them, moves pending rows to 'pending'
--                    (claim) or 'declined'.
--   backend          sets 'reviewed', passed and the signed item with the service role,
--                    after POST /api/mentor-review has checked the mentor and rubric.
--   everyone else    nothing.
-- Deleting a request never deletes evidence the learner already approved elsewhere.
-- The role lives in auth.users.raw_app_meta_data.bridge_role, which users cannot edit.
-- Timestamps are set by the trigger below, never by the client, so turnaround can be
-- measured. Deleting either auth user deletes the rows (on delete cascade).

create table public.review_requests (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mentor_id uuid not null references auth.users (id) on delete cascade,
  skill text not null check (char_length(skill) between 1 and 100 and skill ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sub_skill_id text not null
    check (char_length(sub_skill_id) between 1 and 100 and sub_skill_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  repo_url text not null check (char_length(repo_url) between 9 and 500 and repo_url like 'https://%'),
  note text not null default '' check (char_length(note) <= 1000),
  precheck jsonb check (precheck is null or (jsonb_typeof(precheck) = 'object' and pg_column_size(precheck) <= 16384)),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'withdrawn', 'declined')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  reviewed_at timestamptz,
  declined_at timestamptz,
  withdrawn_at timestamptz,
  decline_reason text check (char_length(decline_reason) between 1 and 300),
  passed boolean,
  evidence_id text check (char_length(evidence_id) between 1 and 64),
  evidence jsonb check (evidence is null or (jsonb_typeof(evidence) = 'object' and pg_column_size(evidence) <= 16384)),
  check (learner_id <> mentor_id),
  -- Fields follow the status.
  check (status <> 'pending' or (reviewed_at is null and declined_at is null and withdrawn_at is null)),
  check (status <> 'reviewed' or (reviewed_at is not null and passed is not null)),
  check (status <> 'declined' or (declined_at is not null and decline_reason is not null)),
  check (status <> 'withdrawn' or withdrawn_at is not null),
  check (status = 'reviewed' or (passed is null and evidence_id is null and evidence is null)),
  check (status = 'declined' or decline_reason is null),
  check ((evidence_id is null) = (evidence is null)),
  check (evidence_id is null or passed)
);

create index review_requests_mentor_pending on public.review_requests (mentor_id, created_at)
  where status = 'pending';
create index review_requests_learner_created on public.review_requests (learner_id, created_at desc);
-- One open request per learner, mentor and track step (the 5-open cap is enforced in code).
create unique index review_requests_one_pending_per_step
  on public.review_requests (learner_id, mentor_id, skill, sub_skill_id) where status = 'pending';

-- ------------------------------------------------------------------ mentor check
-- Answers one yes/no question about the target account and returns nothing else.
create function public.is_bridge_mentor(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select u.raw_app_meta_data ->> 'bridge_role' from auth.users u where u.id = target) = 'mentor',
    false
  );
$$;

revoke execute on function public.is_bridge_mentor(uuid) from public, anon;
grant execute on function public.is_bridge_mentor(uuid) to authenticated;

-- ---------------------------------------------------------------------- trigger
-- Request content is frozen, closed requests are frozen, and every timestamp is
-- set here from now(), whatever the client sent.
create function public.review_requests_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.claimed_at := null;
    return new;
  end if;
  if new.learner_id <> old.learner_id or new.mentor_id <> old.mentor_id or new.skill <> old.skill
     or new.sub_skill_id <> old.sub_skill_id or new.repo_url <> old.repo_url or new.note <> old.note
     or new.precheck is distinct from old.precheck or new.created_at <> old.created_at then
    raise exception 'review request content cannot change';
  end if;
  if old.status <> 'pending' then
    raise exception 'review request is closed';
  end if;
  -- First claim wins; a claim can never be cleared.
  new.claimed_at := case
    when old.claimed_at is not null then old.claimed_at
    when new.claimed_at is not null then now()
    else null
  end;
  new.reviewed_at := case when new.status = 'reviewed' then now() else null end;
  new.declined_at := case when new.status = 'declined' then now() else null end;
  new.withdrawn_at := case when new.status = 'withdrawn' then now() else null end;
  return new;
end;
$$;

create trigger review_requests_guard
  before insert or update on public.review_requests
  for each row execute function public.review_requests_guard();

-- ----------------------------------------------------------------------- policies
alter table public.review_requests enable row level security;

create policy "review_requests: learner reads own" on public.review_requests
  for select to authenticated using ((select auth.uid()) = learner_id);

create policy "review_requests: learner creates own pending" on public.review_requests
  for insert to authenticated
  with check ((select auth.uid()) = learner_id and status = 'pending');

-- Restrictive: combined with AND on top of the insert policy above.
create policy "review_requests: target must be a mentor" on public.review_requests
  as restrictive for insert to authenticated
  with check (public.is_bridge_mentor(mentor_id));

create policy "review_requests: learner withdraws own pending" on public.review_requests
  for update to authenticated
  using ((select auth.uid()) = learner_id and status = 'pending')
  with check ((select auth.uid()) = learner_id and status = 'withdrawn');

create policy "review_requests: mentor reads addressed" on public.review_requests
  for select to authenticated using ((select auth.uid()) = mentor_id);

-- Claim (stays pending) or decline only. 'reviewed' is never reachable with a user token.
create policy "review_requests: mentor claims or declines addressed pending" on public.review_requests
  for update to authenticated
  using ((select auth.uid()) = mentor_id and status = 'pending')
  with check ((select auth.uid()) = mentor_id and status in ('pending', 'declined'));

create policy "review_requests: learner deletes own closed" on public.review_requests
  for delete to authenticated
  using ((select auth.uid()) = learner_id and status <> 'pending');

revoke all on public.review_requests from anon;
revoke insert, update, delete, truncate on public.review_requests from authenticated;
grant insert (learner_id, mentor_id, skill, sub_skill_id, repo_url, note, precheck)
  on public.review_requests to authenticated;
-- passed, evidence_id and evidence: service role only.
grant update (status, claimed_at, decline_reason) on public.review_requests to authenticated;
grant delete on public.review_requests to authenticated;
