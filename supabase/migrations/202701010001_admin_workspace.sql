-- DeepRWA shared Admin Workspace. Run once in Supabase SQL Editor.
-- Access is only granted by admin_members; browser clients get no direct table privileges.
create table if not exists public.admin_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','editor','analyst')),
  created_at timestamptz not null default now()
);

create table if not exists public.gift_recipients (
  id text primary key check (id ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  display_name text not null check (length(display_name) between 1 and 80),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  published_config jsonb check (published_config is null or jsonb_typeof(published_config) = 'object'),
  published boolean not null default false,
  archived boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists gift_recipients_public_idx on public.gift_recipients(published, archived);

create table if not exists public.gift_revisions (
  revision bigint generated always as identity primary key,
  recipient_id text not null,
  display_name text not null,
  config jsonb not null,
  action text not null check (action in ('save','publish','archive','restore')),
  actor uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists gift_revisions_recipient_idx on public.gift_revisions(recipient_id, revision desc);

create table if not exists public.gift_state (
  id smallint primary key default 1 check (id = 1),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into public.gift_state(id) values (1) on conflict (id) do nothing;

create table if not exists public.gift_events (
  id bigint generated always as identity primary key,
  recipient_id text not null default 'unknown',
  event_type text not null check (event_type in ('gift_opened','message_viewed','photo_previewed','celebration','new_name')),
  created_at timestamptz not null default now()
);
create index if not exists gift_events_created_idx on public.gift_events(created_at desc);
create index if not exists gift_events_recipient_idx on public.gift_events(recipient_id, created_at desc);

create table if not exists public.app_announcements (
  id bigint generated always as identity primary key,
  title text not null check (length(title) between 1 and 140),
  body text not null check (length(body) between 1 and 3000),
  audience text not null default 'both' check (audience in ('app','gift','both')),
  severity text not null default 'info' check (severity in ('info','success','warning','security')),
  published boolean not null default false,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists app_announcements_active_idx on public.app_announcements(published, starts_at desc);

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor uuid references auth.users(id) on delete set null,
  action text not null,
  target text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Deny direct browser access. The Express server uses its server-only service key
-- and checks admin_members on every protected request.
do $$ declare t text; begin
  foreach t in array array['admin_members','gift_recipients','gift_revisions','gift_state','gift_events','app_announcements','admin_audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end $$;

-- One-time bootstrap (replace the email with the exact email of your DeepRWA account):
-- insert into public.admin_members(user_id, role)
-- select id, 'owner' from auth.users where lower(email)=lower('YOUR_LOGIN_EMAIL')
-- on conflict (user_id) do update set role='owner';

-- Public read-only gift portraits; only the server service key can upload/replace.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gift-photos', 'gift-photos', true, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=8388608, allowed_mime_types=array['image/jpeg','image/png','image/webp'];
do $$ begin
  create policy "Gift photos are public to view" on storage.objects for select to anon, authenticated using (bucket_id = 'gift-photos');
exception when duplicate_object then null; end $$;
