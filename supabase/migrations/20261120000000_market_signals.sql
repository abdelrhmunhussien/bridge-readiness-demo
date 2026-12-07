-- BRIDGE: market signals, requirement proposals and approved requirement-set versions.
-- See PROJECT_BRIEF.md "Market signals contract" and MARKET_ANALYSIS.md.
--
-- Who can do what:
--   backend (service role)   reads and writes all three tables, after the operator check
--                            (X-Bridge-Admin-Secret) in routes/market.py.
--   anon / authenticated     read ONLY the public columns of requirement_set_versions
--                            (role_id, version, changed_on, change_note, criteria,
--                            signal_count). Nothing else, and no writes anywhere.
-- Signals carry a contributor and a free-text observation: they and the proposals are
-- service-role only (RLS on, no policy, every grant revoked from anon and authenticated).
-- A row in requirement_set_versions exists only for an approved version; the primary key
-- (role_id, version) makes two racing approvals for the same version fail with 409.

-- ----------------------------------------------------------------- market_signals
create table public.market_signals (
  id text primary key check (char_length(id) between 1 and 100 and id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  role_id text not null check (char_length(role_id) between 1 and 100 and role_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  region text not null check (char_length(region) between 1 and 200),
  observation text not null check (char_length(observation) between 1 and 1000),
  contributor text not null check (char_length(contributor) between 1 and 200),
  observed_on date not null,
  source text not null check (char_length(source) between 1 and 200),
  skills text[] not null default '{}' check (cardinality(skills) <= 20),
  criterion_ids text[] not null default '{}' check (cardinality(criterion_ids) <= 20),
  created_at timestamptz not null default now(),
  check (cardinality(skills) + cardinality(criterion_ids) >= 1)
);

create index market_signals_role_created on public.market_signals (role_id, created_at);

-- ----------------------------------------------------------- requirement_proposals
create table public.requirement_proposals (
  id text primary key check (char_length(id) between 1 and 200 and id ~ '^proposal-[a-z0-9]+(-[a-z0-9]+)*$'),
  role_id text not null check (char_length(role_id) between 1 and 100 and role_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  region text check (region is null or char_length(region) between 1 and 200),
  base_version integer not null check (base_version >= 1),
  created_on date not null,
  signal_ids text[] not null default '{}',
  changes jsonb not null check (jsonb_typeof(changes) = 'array' and pg_column_size(changes) <= 65536),
  proposed_criteria jsonb not null
    check (jsonb_typeof(proposed_criteria) = 'array' and pg_column_size(proposed_criteria) <= 131072),
  rationale text not null check (char_length(rationale) between 1 and 4000),
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'stale')),
  approved_version integer check (approved_version is null or approved_version > base_version),
  approved_by text check (approved_by is null or char_length(approved_by) between 1 and 100),
  approved_on date,
  created_at timestamptz not null default now(),
  -- Approval fields are set together, and only on an approved proposal.
  check ((status = 'approved') = (approved_version is not null)),
  check ((approved_version is null) = (approved_by is null) and (approved_by is null) = (approved_on is null))
);

create index requirement_proposals_role_created on public.requirement_proposals (role_id, created_at);

-- -------------------------------------------------------- requirement_set_versions
create table public.requirement_set_versions (
  role_id text not null check (char_length(role_id) between 1 and 100 and role_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  version integer not null check (version >= 2),       -- version 1 always comes from the data file
  changed_on date not null,
  -- Public "why" for students: no private names or confidential employer details.
  change_note text not null check (char_length(change_note) between 10 and 500),
  criteria jsonb not null
    check (jsonb_typeof(criteria) = 'array' and jsonb_array_length(criteria) >= 1 and pg_column_size(criteria) <= 131072),
  signal_count integer not null check (signal_count >= 0),
  -- Service-role only columns (no column grant below).
  source_urls text[] not null default '{}',
  market_signal_ids text[] not null default '{}',
  proposal_id text references public.requirement_proposals (id) on delete restrict,
  approved_by text check (approved_by is null or char_length(approved_by) between 1 and 100),
  created_at timestamptz not null default now(),
  primary key (role_id, version),
  check (signal_count = cardinality(market_signal_ids))
);

-- --------------------------------------------------------------------------- RLS
alter table public.market_signals enable row level security;
alter table public.requirement_proposals enable row level security;
alter table public.requirement_set_versions enable row level security;

-- Signals and proposals: no policy at all, so only the service role (which bypasses
-- RLS) can touch them. Grants are revoked too, so a later policy cannot open them by accident.
revoke all on public.market_signals from anon, authenticated;
revoke all on public.requirement_proposals from anon, authenticated;

-- Approved versions: public read of the public columns only. No write grant for users.
revoke all on public.requirement_set_versions from anon, authenticated;
grant select (role_id, version, changed_on, change_note, criteria, signal_count)
  on public.requirement_set_versions to anon, authenticated;

create policy "requirement_set_versions: anyone reads approved versions"
  on public.requirement_set_versions for select to anon, authenticated
  using (true);
