-- Anonymous Gift page visit sessions. No names typed by visitors, IP addresses,
-- user-agent strings, or message contents are stored.
create table if not exists public.gift_visits (
  visit_id uuid primary key,
  recipient_id text not null default 'unknown',
  started_at timestamptz not null default now(),
  gift_opened_at timestamptz,
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  check (recipient_id = 'unknown' or recipient_id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  check (ended_at is null or ended_at >= started_at)
);
alter table public.gift_visits add column if not exists gift_opened_at timestamptz;

create index if not exists gift_visits_started_idx
  on public.gift_visits (started_at desc);
create index if not exists gift_visits_recipient_started_idx
  on public.gift_visits (recipient_id, started_at desc);
create index if not exists gift_visits_last_seen_idx
  on public.gift_visits (last_seen_at desc) where ended_at is null;

alter table public.gift_visits enable row level security;
revoke all on table public.gift_visits from anon, authenticated;
grant all on table public.gift_visits to service_role;
