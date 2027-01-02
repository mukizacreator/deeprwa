-- Suppress bundled built-in gift recipients without editing or moving their assets.
create table if not exists public.gift_recipient_exclusions (
  recipient_id text primary key check (recipient_id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  deleted_by uuid references auth.users(id) on delete set null,
  deleted_at timestamptz not null default now()
);
alter table public.gift_recipient_exclusions enable row level security;
revoke all on table public.gift_recipient_exclusions from anon, authenticated;
grant all on table public.gift_recipient_exclusions to service_role;

-- Delete history entries remain private to the service role and audit history.
alter table public.gift_revisions
  drop constraint if exists gift_revisions_action_check;
alter table public.gift_revisions
  add constraint gift_revisions_action_check
  check (action in ('save', 'publish', 'archive', 'restore', 'draft.discard', 'delete'));
