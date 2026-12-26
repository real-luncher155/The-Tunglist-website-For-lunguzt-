-- Allow owners and list moderators/admins to permanently delete run submissions.
-- Public RPC is SECURITY INVOKER; authorization is enforced in private function.
create or replace function private.delete_run_submission(p_submission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor_id uuid := (select auth.uid());
  deleted_id uuid;
begin
  if actor_id is null then
    raise exception 'You must be signed in to delete a submission.' using errcode = '42501';
  end if;

  if private.current_user_is_banned() then
    raise exception 'Banned accounts cannot delete submissions.' using errcode = '42501';
  end if;

  delete from public.run_submissions as submission
  where submission.id = p_submission_id
    and (
      submission.user_id = actor_id
      or exists (
        select 1 from public.profiles as actor
        where actor.id = actor_id
          and actor.role in ('admin', 'moderator')
      )
    )
  returning submission.id into deleted_id;

  if deleted_id is null then
    raise exception 'Submission not found or you do not have permission to delete it.' using errcode = '42501';
  end if;
end;
$function$;

revoke all on function private.delete_run_submission(uuid) from public, anon, authenticated;
grant execute on function private.delete_run_submission(uuid) to authenticated;

create or replace function public.delete_run_submission(p_submission_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $function$
  select private.delete_run_submission(p_submission_id);
$function$;

revoke all on function public.delete_run_submission(uuid) from public, anon;
grant execute on function public.delete_run_submission(uuid) to authenticated;

notify pgrst, 'reload schema';
