-- Storage bucket for public level showcase videos.
-- Videos are public to watch; only active moderators/admins can upload or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'level-showcases',
  'level-showcases',
  true,
  52428800,
  array['video/mp4', 'video/webm', 'video/x-matroska', 'video/matroska']::text[]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Moderators can upload level showcases" on storage.objects;
create policy "Moderators can upload level showcases"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'level-showcases'
  and not private.current_user_is_banned()
  and exists (
    select 1
    from public.profiles as actor
    where actor.id = (select auth.uid())
      and actor.role in ('admin', 'moderator')
  )
);

drop policy if exists "Moderators can view level showcase files" on storage.objects;
create policy "Moderators can view level showcase files"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'level-showcases'
  and not private.current_user_is_banned()
  and exists (
    select 1
    from public.profiles as actor
    where actor.id = (select auth.uid())
      and actor.role in ('admin', 'moderator')
  )
);

drop policy if exists "Moderators can delete level showcases" on storage.objects;
create policy "Moderators can delete level showcases"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'level-showcases'
  and not private.current_user_is_banned()
  and exists (
    select 1
    from public.profiles as actor
    where actor.id = (select auth.uid())
      and actor.role in ('admin', 'moderator')
  )
);

notify pgrst, 'reload schema';
