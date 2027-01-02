-- Full DeepRWA system prompt override managed by authorized account admins.
create table if not exists public.deeprwa_system_prompt (
  id smallint primary key default 1 check (id = 1),
  prompt_text text not null check (length(prompt_text) between 1 and 40000),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.deeprwa_system_prompt enable row level security;
revoke all on table public.deeprwa_system_prompt from anon, authenticated;
grant all on table public.deeprwa_system_prompt to service_role;
