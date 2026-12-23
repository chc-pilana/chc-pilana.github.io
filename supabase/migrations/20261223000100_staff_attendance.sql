create table public.employees (
  id uuid primary key references auth.users(id) on delete restrict,
  staff_id text not null unique check (staff_id ~ '^[A-Z0-9][A-Z0-9._-]{1,31}$'),
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  department text not null check (char_length(btrim(department)) between 1 and 80),
  role text not null default 'employee' check (role in ('employee', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  started_at timestamptz not null,
  ended_at timestamptz,
  start_photo text not null unique,
  end_photo text unique,
  check (ended_at is null or ended_at >= started_at),
  check ((ended_at is null) = (end_photo is null))
);

create unique index shifts_one_open_per_employee on public.shifts (employee_id) where ended_at is null;
create index shifts_employee_and_start on public.shifts (employee_id, started_at desc);
create index shifts_start on public.shifts (started_at desc);
create index shifts_end on public.shifts (ended_at) where ended_at is not null;

alter table public.employees enable row level security;
alter table public.shifts enable row level security;
revoke all on public.employees, public.shifts from anon, authenticated;
grant select on public.employees, public.shifts to authenticated;
grant select on public.employees, public.shifts to service_role;

create function public.attendance_is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.employees
    where id = (select auth.uid()) and active and role = 'admin');
$$;

create function public.attendance_is_active()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.employees where id = (select auth.uid()) and active);
$$;

revoke all on function public.attendance_is_admin(), public.attendance_is_active() from public, anon, authenticated;
grant execute on function public.attendance_is_admin(), public.attendance_is_active() to authenticated;

create policy attendance_employee_read on public.employees for select to authenticated
  using ((id = (select auth.uid()) and active) or (select public.attendance_is_admin()));

create policy attendance_shift_read on public.shifts for select to authenticated
  using ((select public.attendance_is_admin()) or (employee_id = (select auth.uid()) and (select public.attendance_is_active())));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attendance-photos', 'attendance-photos', false, 2097152, array['image/jpeg']);

create policy attendance_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'attendance-photos' and (select public.attendance_is_active())
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$')
);

create policy attendance_photo_read on storage.objects for select to authenticated using (
  bucket_id = 'attendance-photos' and exists (
    select 1 from public.shifts where start_photo = storage.objects.name or end_photo = storage.objects.name
  )
);

create function public.mark_attendance(p_action text, p_request_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  worker uuid := auth.uid();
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

  select id into shift_id from public.shifts
    where employee_id = worker and ((p_action = 'start' and start_photo = photo_path) or (p_action = 'end' and end_photo = photo_path));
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

revoke all on function public.mark_attendance(text, uuid) from public, anon, authenticated;
grant execute on function public.mark_attendance(text, uuid) to authenticated;

create function public.set_employee_active(p_employee_id uuid, p_active boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.attendance_is_admin() then raise exception 'Administrator access is required.'; end if;
  perform 1 from public.employees where id = p_employee_id and role = 'employee' for update;
  if not found or p_active is null then raise exception 'This employee account cannot be changed.'; end if;
  if not p_active and exists (select 1 from public.shifts where employee_id = p_employee_id and ended_at is null) then
    raise exception 'This employee must end their open shift before deactivation.';
  end if;
  update public.employees set active = p_active where id = p_employee_id;
end;
$$;

revoke all on function public.set_employee_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_employee_active(uuid, boolean) to authenticated;

create function public.attendance_create_employee_profile()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  profile jsonb := new.raw_app_meta_data -> 'chc_attendance';
begin
  if jsonb_typeof(profile) = 'object' then
    insert into public.employees (id, staff_id, full_name, department, role)
      values (new.id, upper(btrim(profile ->> 'staff_id')), btrim(profile ->> 'full_name'), btrim(profile ->> 'department'), coalesce(profile ->> 'role', 'employee'));
  end if;
  return new;
end;
$$;

revoke all on function public.attendance_create_employee_profile() from public, anon, authenticated;
create trigger attendance_on_auth_user_created after insert on auth.users
  for each row execute function public.attendance_create_employee_profile();
