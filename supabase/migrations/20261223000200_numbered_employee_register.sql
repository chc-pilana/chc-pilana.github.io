drop trigger attendance_on_auth_user_created on auth.users;
drop function public.attendance_create_employee_profile();

alter table public.employees
  drop constraint employees_id_fkey,
  alter column id set default gen_random_uuid(),
  add column auth_user_id uuid unique references auth.users(id) on delete restrict,
  add column employee_number bigint generated always as identity unique,
  add column full_name_en text check (char_length(btrim(full_name_en)) between 1 and 120),
  add column department_en text check (char_length(btrim(department_en)) between 1 and 80);

update public.employees set auth_user_id = id;

create table public.attendance_admins (
  employee_number bigint primary key references public.employees(employee_number) on delete restrict,
  granted_at timestamptz not null default now()
);
alter table public.attendance_admins enable row level security;
revoke all on public.attendance_admins from public, anon, authenticated;
grant select on public.attendance_admins to authenticated, service_role;

insert into public.attendance_admins (employee_number)
select employee_number from public.employees where role = 'admin';

create function public.attendance_employee_id()
returns uuid language sql stable security definer set search_path = ''
as $$
  select id from public.employees where auth_user_id = (select auth.uid()) and active;
$$;
revoke all on function public.attendance_employee_id() from public, anon, authenticated;
grant execute on function public.attendance_employee_id() to authenticated;

create or replace function public.attendance_is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.employees e join public.attendance_admins a using (employee_number)
    where e.id = (select public.attendance_employee_id()));
$$;

create or replace function public.attendance_is_active()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.attendance_employee_id() is not null;
$$;

create policy attendance_admin_read on public.attendance_admins for select to authenticated
  using ((select public.attendance_is_admin()));

drop policy attendance_employee_read on public.employees;
create policy attendance_employee_read on public.employees for select to authenticated
  using (id = (select public.attendance_employee_id()) or (select public.attendance_is_admin()));

drop policy attendance_shift_read on public.shifts;
create policy attendance_shift_read on public.shifts for select to authenticated
  using (employee_id = (select public.attendance_employee_id()) or (select public.attendance_is_admin()));

drop policy attendance_photo_upload on storage.objects;
create policy attendance_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'attendance-photos'
  and name ~ ('^' || (select public.attendance_employee_id())::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$')
);

create or replace function public.mark_attendance(p_action text, p_request_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  worker uuid := public.attendance_employee_id();
  photo_path text := worker::text || '/' || p_request_id::text || '.jpg';
  shift_id uuid;
  shift_started timestamptz;
  marked_at timestamptz;
begin
  if p_action is null or p_action not in ('start', 'end') or p_request_id is null then
    raise exception 'Choose Start shift or End shift and capture a photo.';
  end if;
  perform 1 from public.employees where id = worker and active for update;
  if not found then raise exception 'Your staff account is unavailable.'; end if;

  select id into shift_id from public.shifts where employee_id = worker
    and ((p_action = 'start' and start_photo = photo_path) or (p_action = 'end' and end_photo = photo_path));
  if found then return shift_id; end if;
  if exists (select 1 from public.shifts where start_photo = photo_path or end_photo = photo_path) then
    raise exception 'Take a new photo for this action.';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'attendance-photos' and name = photo_path) then
    raise exception 'Upload a photo before recording your shift.';
  end if;

  select id, started_at into shift_id, shift_started from public.shifts where employee_id = worker and ended_at is null;
  marked_at := clock_timestamp();
  if p_action = 'start' then
    if shift_id is not null then raise exception 'You already have an open shift. End it before starting another.'; end if;
    insert into public.shifts (employee_id, started_at, start_photo) values (worker, marked_at, photo_path) returning id into shift_id;
  else
    if shift_id is null then raise exception 'You do not have an open shift to end.'; end if;
    update public.shifts set ended_at = greatest(marked_at, shift_started), end_photo = photo_path where id = shift_id;
  end if;
  return shift_id;
end;
$$;

create or replace function public.set_employee_active(p_employee_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.attendance_is_admin() then raise exception 'Administrator access is required.'; end if;
  perform 1 from public.employees e where e.id = p_employee_id and not exists (
    select 1 from public.attendance_admins a where a.employee_number = e.employee_number
  ) for update;
  if not found or p_active is null then raise exception 'This employee account cannot be changed.'; end if;
  if not p_active and exists (select 1 from public.shifts where employee_id = p_employee_id and ended_at is null) then
    raise exception 'This employee must end their open shift before deactivation.';
  end if;
  update public.employees set active = p_active where id = p_employee_id;
end;
$$;

alter table public.employees drop column role, drop column staff_id;

create function public.add_attendance_employee(p_full_name text, p_designation text, p_full_name_en text default null, p_designation_en text default null)
returns public.employees language plpgsql security definer set search_path = ''
as $$
declare
  employee public.employees;
begin
  if not public.attendance_is_admin() then raise exception 'Administrator access is required.'; end if;
  if coalesce(char_length(btrim(p_full_name)), 0) not between 1 and 120 or coalesce(char_length(btrim(p_designation)), 0) not between 1 and 80 then
    raise exception 'Enter a name and designation.';
  end if;
  insert into public.employees (full_name, department, full_name_en, department_en)
    values (btrim(p_full_name), btrim(p_designation), nullif(btrim(p_full_name_en), ''), nullif(btrim(p_designation_en), '')) returning * into employee;
  return employee;
end;
$$;
revoke all on function public.add_attendance_employee(text, text, text, text) from public, anon, authenticated;
grant execute on function public.add_attendance_employee(text, text, text, text) to authenticated;

create function public.attendance_link_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  serial_number bigint := (new.raw_app_meta_data ->> 'chc_employee_number')::bigint;
begin
  if serial_number is not null then
    if new.email is distinct from ('employee-' || serial_number::text || '@chc-pilana.invalid') then
      raise exception 'The login alias does not match the employee ID.';
    end if;
    update public.employees set auth_user_id = new.id
      where employee_number = serial_number and auth_user_id is null and active;
    if not found then raise exception 'This employee is unavailable or already has a login.'; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.attendance_link_auth_user() from public, anon, authenticated;
create trigger attendance_on_auth_user_created after insert on auth.users
  for each row execute function public.attendance_link_auth_user();

do $$
begin
  if exists (select 1 from public.employees) then
    raise exception 'The initial register requires an empty employee directory to reserve employee ID 1.';
  end if;
end;
$$;

insert into public.employees (full_name, department, full_name_en, department_en)
select full_name, designation, english_name, english_designation from (values
  (1, 'डॉ. सुधीर शर्मा', 'MS', 'Dr. Sudhir Sharma', 'MS'),
  (2, 'सुनीता', 'वार्ड आया', 'Sunita', 'Ward attendant'),
  (3, 'प्रदीप कुमार', 'फार्मेसिस्ट', 'Pradeep Kumar', 'Pharmacist'),
  (4, 'आशीष कुमार', 'फार्मेसिस्ट', 'Ashish Kumar', 'Pharmacist'),
  (5, 'किशोर कुमार प्रजापति', 'फार्मेसिस्ट', 'Kishore Kumar Prajapati', 'Pharmacist'),
  (6, 'डॉ. शिखा', 'DH', 'Dr. Shikha', 'DH'),
  (7, 'डॉ. पल्लवी हसीजा', 'MO', 'Dr. Pallavi Hasija', 'MO'),
  (8, 'डॉ. पूजा त्यागी', 'MO', 'Dr. Pooja Tyagi', 'MO'),
  (9, 'डॉ. रवि शंकर', 'MO', 'Dr. Ravi Shankar', 'MO'),
  (10, 'प्रियांका पुंडीर', 'SN', 'Priyanka Pundir', 'SN'),
  (11, 'अंजू', 'SN', 'Anju', 'SN'),
  (12, 'उमा रानी', 'LHV', 'Uma Rani', 'LHV'),
  (13, 'अमर पाल', 'SN', 'Amar Pal', 'SN'),
  (14, 'श्रीमती उमीता', 'ANM', 'Mrs. Umita', 'ANM'),
  (15, 'सचिन यादव', 'LT', 'Sachin Yadav', 'LT'),
  (16, 'कृष्णा यादव', 'LT', 'Krishna Yadav', 'LT'),
  (17, 'संजीव कुमार', 'वार्ड बॉय', 'Sanjeev Kumar', 'Ward boy'),
  (18, 'शिव कुमार', 'एक्स-रे', 'Shiv Kumar', 'X-ray')
) as roster(position, full_name, designation, english_name, english_designation)
order by position;

insert into public.attendance_admins (employee_number) values (1);
