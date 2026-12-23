create or replace function public.attendance_link_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  serial_number bigint := (new.raw_app_meta_data ->> 'chc_employee_number')::bigint;
begin
  if serial_number is null or exists (
    select 1 from public.employees where employee_number = serial_number and auth_user_id = new.id
  ) then return new; end if;

  if new.email is distinct from ('employee-' || serial_number::text || '@chc-pilana.invalid') then
    raise exception 'The login alias does not match the employee ID.';
  end if;
  update public.employees set auth_user_id = new.id
    where employee_number = serial_number and auth_user_id is null and active;
  if not found then raise exception 'This employee is unavailable or already has a login.'; end if;
  return new;
end;
$$;

drop trigger attendance_on_auth_user_created on auth.users;
create trigger attendance_on_auth_user_created after insert or update of raw_app_meta_data on auth.users
  for each row execute function public.attendance_link_auth_user();

update public.employees as employee set auth_user_id = account.id
  from auth.users as account
  where account.raw_app_meta_data ->> 'chc_employee_number' = employee.employee_number::text
    and account.email = 'employee-' || employee.employee_number::text || '@chc-pilana.invalid'
    and employee.auth_user_id is null and employee.active;
