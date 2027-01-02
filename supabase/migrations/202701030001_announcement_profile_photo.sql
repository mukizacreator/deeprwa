-- Optional public announcement profile photo. Existing announcements remain valid.
alter table public.app_announcements
  add column if not exists photo_url text;

alter table public.app_announcements
  drop constraint if exists app_announcements_photo_url_check;
alter table public.app_announcements
  add constraint app_announcements_photo_url_check
  check (photo_url is null or (length(photo_url) <= 1000 and photo_url ~ '^https://'));
