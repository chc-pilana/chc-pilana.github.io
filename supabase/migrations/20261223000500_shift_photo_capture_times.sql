alter table public.shifts
  add column start_photo_taken_at timestamptz,
  add column end_photo_taken_at timestamptz,
  add constraint shifts_check_in_capture_finite check (isfinite(start_photo_taken_at)),
  add constraint shifts_check_out_capture_finite check (isfinite(end_photo_taken_at)),
  add constraint shifts_check_out_capture_requires_photo check (end_photo_taken_at is null or end_photo is not null);

alter function public.mark_attendance(text, uuid) rename to attendance_mark_shift_at_server_time;
revoke all on function public.attendance_mark_shift_at_server_time(text, uuid) from public, anon, authenticated, service_role;

create function public.mark_attendance(p_action text, p_request_id uuid, p_photo_taken_at timestamptz default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  shift_id uuid;
begin
  if p_photo_taken_at is not null and not isfinite(p_photo_taken_at) then
    raise exception 'The photo capture time is invalid.';
  end if;

  shift_id := public.attendance_mark_shift_at_server_time(p_action, p_request_id);
  if p_photo_taken_at is not null and p_action = 'start' then
    update public.shifts set start_photo_taken_at = p_photo_taken_at
      where id = shift_id and start_photo_taken_at is null;
  elsif p_photo_taken_at is not null then
    update public.shifts set end_photo_taken_at = p_photo_taken_at
      where id = shift_id and end_photo_taken_at is null;
  end if;
  return shift_id;
end;
$$;

revoke all on function public.mark_attendance(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.mark_attendance(text, uuid, timestamptz) to authenticated;
