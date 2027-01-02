-- Generated chat images are intentionally public so a chat can display them
-- without exposing the private uploads bucket used for user attachments.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'deeprwa-generated-images',
  'deeprwa-generated-images',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
