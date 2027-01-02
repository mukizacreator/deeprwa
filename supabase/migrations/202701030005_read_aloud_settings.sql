create table if not exists public.deeprwa_speech_settings (
  id smallint primary key default 1 check (id = 1),
  prefix_text text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  constraint deeprwa_speech_settings_prefix_length check (char_length(prefix_text) <= 1000)
);

alter table public.deeprwa_speech_settings enable row level security;

insert into public.deeprwa_speech_settings (id, prefix_text)
values (1, '')
on conflict (id) do nothing;
