do $$
declare
  max_number bigint;
  sequence_name text := pg_get_serial_sequence('public.employees', 'employee_number');
begin
  select coalesce(max(employee_number), 0) into max_number from public.employees;
  if max_number > 0 then
    perform setval(sequence_name, max_number, true);
  else
    perform setval(sequence_name, 1, false);
  end if;
end;
$$;

create or replace function public.add_attendance_employee(p_full_name text, p_designation text)
returns public.employees language plpgsql security definer set search_path = ''
as $$
declare
  employee public.employees;
  name text := btrim(p_full_name);
  designation text := btrim(p_designation);
  max_number bigint;
  sequence_name text := pg_get_serial_sequence('public.employees', 'employee_number');
begin
  if not public.attendance_is_admin() then raise exception 'Administrator access is required.'; end if;
  if coalesce(char_length(name), 0) not between 1 and 120 or coalesce(char_length(designation), 0) not between 1 and 80 then
    raise exception 'Enter a name and designation.';
  end if;
  if name !~ '[A-Za-z]' or name ~ '[^A-Za-z .''’-]' or designation !~ '[A-Za-z]' or designation ~ '[^A-Za-z0-9 ./,''’()&+-]' then
    raise exception 'Enter the name and designation in English.';
  end if;

  lock table public.employees in share row exclusive mode;
  select coalesce(max(employee_number), 0) into max_number from public.employees;
  if max_number > 0 then
    perform setval(sequence_name, max_number, true);
  else
    perform setval(sequence_name, 1, false);
  end if;

  insert into public.employees (full_name, department) values (name, designation) returning * into employee;
  return employee;
end;
$$;

revoke all on function public.add_attendance_employee(text, text) from public, anon, authenticated;
grant execute on function public.add_attendance_employee(text, text) to authenticated;
