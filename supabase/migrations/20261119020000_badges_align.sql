-- BRIDGE: align public.badges with the Python badge model (models/badges.py,
-- services/badges.py, badge-rules-v1). See PROJECT_BRIEF.md "Trust layer contract".
--
-- 20261119000100_badges.sql and the Python model were built separately. This file
-- fixes the mismatches without editing that migration:
--   - visibility: 'private' | 'link' (was 'private' | 'public').
--   - type: fixed values from the model (only 'skill_evidence' for now).
--   - not_covered: text[] (was a single text column).
--   - scope: a jsonb object (roleId, roleTitle, company, criterionId, criterionLabel,
--     requirementVersion), was free text.
--   - evidence: new jsonb array of the shown items (id, claim, category, sourceType,
--     trustLevel, reviewer). No quote and no source file are ever stored here.
--   - status is no longer stored: active, expired and renewal_due are computed by code
--     on every read. Only revocation is stored: revoked_on plus revoked_reason.
--
-- Writes stay service-role only (the backend, after code checks eligibility).
-- Nothing has written this table yet (the backend used an in-memory store), so the
-- migration refuses to run on a non-empty table instead of guessing conversions.

do $$
begin
  if exists (select 1 from public.badges) then
    raise exception 'public.badges is not empty; convert existing rows by hand before aligning';
  end if;
end
$$;

drop policy if exists "badges: anyone reads public" on public.badges;
drop policy if exists "badges: holder reads own" on public.badges;

-- Old checks replaced below (names are Postgres defaults from the first migration).
alter table public.badges drop constraint if exists badges_type_check;
alter table public.badges drop constraint if exists badges_scope_check;
alter table public.badges drop constraint if exists badges_not_covered_check;
alter table public.badges drop constraint if exists badges_reviewer_check;
alter table public.badges drop constraint if exists badges_visibility_check;
alter table public.badges drop constraint if exists badges_status_check;
alter table public.badges drop constraint if exists badges_check1;   -- status <> 'revoked' or revoked_reason

alter table public.badges drop column status;

alter table public.badges alter column not_covered drop default;
alter table public.badges
  alter column not_covered type text[] using case when not_covered = '' then '{}'::text[] else array[not_covered] end;
alter table public.badges alter column not_covered set default '{}'::text[];

alter table public.badges alter column scope type jsonb using scope::jsonb;

alter table public.badges add column evidence jsonb not null;
alter table public.badges add column revoked_on date;

alter table public.badges
  add constraint badges_type_check check (type in ('skill_evidence')),
  add constraint badges_visibility_check check (visibility in ('private', 'link')),
  add constraint badges_scope_check check (jsonb_typeof(scope) = 'object' and pg_column_size(scope) <= 4096),
  add constraint badges_not_covered_check check (
    cardinality(not_covered) <= 200 and array_position(not_covered, null) is null),
  add constraint badges_evidence_check check (
    jsonb_typeof(evidence) = 'array'
    and jsonb_array_length(evidence) = cardinality(evidence_ids)
    and pg_column_size(evidence) <= 262144),
  add constraint badges_reviewer_check check (char_length(reviewer) between 1 and 1000),
  add constraint badges_revocation_check check ((revoked_on is null) = (revoked_reason is null)),
  add constraint badges_revoked_on_check check (revoked_on is null or revoked_on >= issued_on);

-- Reads. The backend reads with the service role and enforces holder-only or link
-- visibility in code (routes/badges.py). These policies cover direct PostgREST reads:
--   - the holder reads their own badges;
--   - a 'link' badge is readable by anyone who already has its id, sent as the
--     x-bridge-badge-id request header. A filter-less select returns nothing, so
--     link badges (and their holders' ids) cannot be listed with the public anon key.
create policy "badges: holder reads own" on public.badges
  for select to authenticated using ((select auth.uid()) = holder_id);
create policy "badges: anyone with the id reads link badges" on public.badges
  for select to anon, authenticated using (
    visibility = 'link'
    and id = (select current_setting('request.headers', true)::json ->> 'x-bridge-badge-id')
  );

-- Still no insert, update or delete policy for users: only the service role writes.
revoke insert, update, delete, truncate on public.badges from anon, authenticated;
