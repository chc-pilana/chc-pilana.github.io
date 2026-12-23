alter table public.shifts
  drop constraint shifts_check1,
  alter column start_photo drop not null,
  add column attendance_source text not null default 'camera',
  add constraint shifts_attendance_source_photos check (
    (attendance_source = 'camera' and start_photo is not null and ((ended_at is null) = (end_photo is null)))
    or (attendance_source = 'reviewed_shift' and ended_at is not null and start_photo is null and end_photo is null)
    or (attendance_source = 'reviewed_checkout' and ended_at is not null and start_photo is not null and end_photo is null)
  );

create table public.attendance_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete restrict,
  target_shift_id uuid references public.shifts(id) on delete restrict,
  shift_id uuid references public.shifts(id) on delete restrict,
  requested_start_at timestamptz not null check (isfinite(requested_start_at)),
  requested_end_at timestamptz not null check (isfinite(requested_end_at)),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewer_id uuid references public.employees(id) on delete restrict,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 500),
  check (requested_end_at > requested_start_at),
  check ((status = 'pending') = (reviewed_at is null and reviewer_id is null)),
  check ((status = 'approved') = (shift_id is not null))
);

create index attendance_requests_employee_submitted on public.attendance_requests (employee_id, submitted_at desc);
create index attendance_requests_status_submitted on public.attendance_requests (status, submitted_at desc);
create unique index attendance_requests_one_pending_checkout on public.attendance_requests (target_shift_id)
  where status = 'pending' and target_shift_id is not null;
create unique index attendance_requests_one_pending_shift on public.attendance_requests (employee_id, requested_start_at, requested_end_at)
  where status = 'pending' and target_shift_id is null;

alter table public.attendance_requests enable row level security;
revoke all on public.attendance_requests from public, anon, authenticated;
grant select on public.attendance_requests to authenticated;
create policy attendance_request_read on public.attendance_requests for select to authenticated
  using (employee_id = (select public.attendance_employee_id()) or (select public.attendance_is_admin()));

create function public.submit_attendance_request(p_start_at timestamptz, p_end_at timestamptz, p_reason text, p_target_shift_id uuid default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  worker uuid := public.attendance_employee_id();
  start_at timestamptz := p_start_at;
  request_id uuid;
begin
  perform 1 from public.employees where id = worker and active for update;
  if not found then raise exception 'Your staff account is unavailable.'; end if;

  if p_target_shift_id is not null then
    select started_at into start_at from public.shifts where id = p_target_shift_id and employee_id = worker and ended_at is null;
    if not found then raise exception 'That shift is no longer open.'; end if;
  end if;

  if start_at is null or p_end_at is null or not isfinite(start_at) or not isfinite(p_end_at)
    or p_end_at <= start_at or p_end_at > clock_timestamp() then
    raise exception 'Enter valid past shift times with the end after the start.';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) not between 1 and 500 then raise exception 'Enter a reason for the request.'; end if;
  if exists (select 1 from public.shifts s where s.employee_id = worker and s.id is distinct from p_target_shift_id
      and tstzrange(s.started_at, s.ended_at, '[)') && tstzrange(start_at, p_end_at, '[)')) then
    raise exception 'The requested times overlap a recorded shift.';
  end if;

  insert into public.attendance_requests (employee_id, target_shift_id, requested_start_at, requested_end_at, reason)
    values (worker, p_target_shift_id, start_at, p_end_at, btrim(p_reason)) returning id into request_id;
  return request_id;
exception
  when unique_violation then raise exception 'You already have a pending request for this shift.';
end;
$$;
revoke all on function public.submit_attendance_request(timestamptz, timestamptz, text, uuid) from public, anon, authenticated;
grant execute on function public.submit_attendance_request(timestamptz, timestamptz, text, uuid) to authenticated;

create function public.review_attendance_request(p_request_id uuid, p_decision text, p_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  request public.attendance_requests;
  target_shift uuid;
begin
  if not public.attendance_is_admin() then raise exception 'Administrator access is required.'; end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then raise exception 'Choose Approve or Reject.'; end if;
  if char_length(p_note) > 500 then raise exception 'The review note is too long.'; end if;

  select * into request from public.attendance_requests where id = p_request_id for update;
  if not found then raise exception 'This request is unavailable.'; end if;
  if request.status = p_decision then return; end if;
  if request.status <> 'pending' then raise exception 'This request has already been reviewed.'; end if;

  if p_decision = 'approved' then
    perform 1 from public.employees where id = request.employee_id for update;
    if exists (select 1 from public.shifts s where s.employee_id = request.employee_id and s.id is distinct from request.target_shift_id
        and tstzrange(s.started_at, s.ended_at, '[)') && tstzrange(request.requested_start_at, request.requested_end_at, '[)')) then
      raise exception 'The requested times overlap a recorded shift.';
    end if;

    if request.target_shift_id is not null then
      update public.shifts set ended_at = request.requested_end_at, attendance_source = 'reviewed_checkout'
        where id = request.target_shift_id and employee_id = request.employee_id and ended_at is null
        returning id into target_shift;
      if not found then raise exception 'That shift is no longer open.'; end if;
    else
      insert into public.shifts (employee_id, started_at, ended_at, attendance_source)
        values (request.employee_id, request.requested_start_at, request.requested_end_at, 'reviewed_shift') returning id into target_shift;
    end if;
  end if;

  update public.attendance_requests
    set status = p_decision, review_note = nullif(btrim(p_note), ''), reviewed_at = clock_timestamp(),
        reviewer_id = public.attendance_employee_id(), shift_id = target_shift
    where id = request.id;
end;
$$;
revoke all on function public.review_attendance_request(uuid, text, text) from public, anon, authenticated;
grant execute on function public.review_attendance_request(uuid, text, text) to authenticated;
