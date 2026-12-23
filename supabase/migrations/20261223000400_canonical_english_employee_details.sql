update public.employees
set full_name = coalesce(nullif(btrim(full_name_en), ''), btrim(full_name)),
    department = coalesce(nullif(btrim(department_en), ''), btrim(department));

alter table public.employees
  add constraint attendance_employee_english_name check (
    full_name ~ '[A-Za-z]' and full_name !~ '[^A-Za-z .''’-]'
  ),
  add constraint attendance_employee_english_designation check (
    department ~ '[A-Za-z]' and department !~ '[^A-Za-z0-9 ./,''’()&+-]'
  );

drop function public.add_attendance_employee(text, text, text, text);
alter table public.employees drop column full_name_en, drop column department_en;

create function public.add_attendance_employee(p_full_name text, p_designation text)
returns public.employees language plpgsql security definer set search_path = ''
as $$
declare
  employee public.employees;
  name text := btrim(p_full_name);
  designation text := btrim(p_designation);
begin
  if not public.attendance_is_admin() then raise exception 'Administrator access is required.'; end if;
  if coalesce(char_length(name), 0) not between 1 and 120 or coalesce(char_length(designation), 0) not between 1 and 80 then
    raise exception 'Enter a name and designation.';
  end if;
  if name !~ '[A-Za-z]' or name ~ '[^A-Za-z .''’-]' or designation !~ '[A-Za-z]' or designation ~ '[^A-Za-z0-9 ./,''’()&+-]' then
    raise exception 'Enter the name and designation in English.';
  end if;

  insert into public.employees (full_name, department) values (name, designation) returning * into employee;
  return employee;
end;
$$;

revoke all on function public.add_attendance_employee(text, text) from public, anon, authenticated;
grant execute on function public.add_attendance_employee(text, text) to authenticated;
