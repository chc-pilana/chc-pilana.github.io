create or replace function public.clear_temporary_password()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'must_change_password'
  where id = auth.uid();
end;
$$;

revoke all on function public.clear_temporary_password() from public, anon, authenticated;
grant execute on function public.clear_temporary_password() to authenticated;
