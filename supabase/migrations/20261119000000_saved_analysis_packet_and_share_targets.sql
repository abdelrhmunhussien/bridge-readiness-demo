-- BRIDGE: saved-analysis packet columns and share-target checks.
-- See PROJECT_BRIEF.md "Storage and sharing contract".
--
-- Privacy (AGENTS.md section 8, Egypt Law 151/2020): a saved analysis holds only the
-- packet the learner approved: role summary, code-computed views, rule versions, and
-- the approved signed evidence items and links the views use. Never CV text beyond
-- each item's verified quote, raw files, exports, recordings, transcripts or profile
-- fields. Rows are still written only by the backend (service role); the policies of
-- 20261117000000 stay in force: owner reads/deletes, viewer reads through an active share.

-- --------------------------------------------------------------------- analyses
alter table public.analyses
  add column role jsonb not null default '{}'::jsonb,
  add column rule_versions jsonb not null default '{}'::jsonb,
  add column evidence jsonb not null default '[]'::jsonb,
  add column links jsonb not null default '[]'::jsonb;

alter table public.analyses
  add constraint analyses_role_is_object check (jsonb_typeof(role) = 'object'),
  add constraint analyses_rule_versions_is_object check (jsonb_typeof(rule_versions) = 'object'),
  add constraint analyses_views_is_object check (jsonb_typeof(views) = 'object'),
  add constraint analyses_evidence_is_array check (jsonb_typeof(evidence) = 'array' and jsonb_array_length(evidence) <= 200),
  add constraint analyses_links_is_array check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 2000),
  -- A packet is small; anything near this size is not a packet.
  add constraint analyses_packet_size check (
    pg_column_size(views) + pg_column_size(evidence) + pg_column_size(links) <= 2 * 1024 * 1024
  );

-- ----------------------------------------------------------------------- shares
-- A learner may share only with a mentor or company account. The role lives in
-- auth.users.raw_app_meta_data.bridge_role, which users cannot edit and cannot read
-- through PostgREST, so this definer function answers one yes/no question and
-- returns nothing else about the target user.
create function public.can_receive_shares(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select u.raw_app_meta_data ->> 'bridge_role' from auth.users u where u.id = target)
      in ('mentor', 'company'),
    false
  );
$$;

revoke execute on function public.can_receive_shares(uuid) from public, anon;
grant execute on function public.can_receive_shares(uuid) to authenticated;

-- Restrictive: combined with AND on top of "shares: learner manages own".
create policy "shares: target must be mentor or company (insert)" on public.shares
  as restrictive for insert to authenticated
  with check (public.can_receive_shares(viewer_id));

-- Re-activating a revoked share (revoked_at back to null) needs the same check;
-- revoking (revoked_at set) is always allowed.
create policy "shares: target must be mentor or company (update)" on public.shares
  as restrictive for update to authenticated
  using (true)
  with check (revoked_at is not null or public.can_receive_shares(viewer_id));

create index shares_learner_created on public.shares (learner_id, created_at desc);
