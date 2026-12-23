alter table public.shifts
  add column start_location jsonb,
  add column end_location jsonb,
  add constraint shifts_location_finite check (
    (start_location is null or (
      (start_location->>'latitude')::double precision between -90 and 90
      and (start_location->>'longitude')::double precision between -180 and 180
      and (start_location->>'accuracy')::double precision >= 0
    ))
    and (end_location is null or (
      (end_location->>'latitude')::double precision between -90 and 90
      and (end_location->>'longitude')::double precision between -180 and 180
      and (end_location->>'accuracy')::double precision >= 0
    ))
  );

drop function public.mark_attendance(text, uuid, timestamptz);

create function public.mark_attendance(
  p_action text,
  p_request_id uuid,
  p_photo_taken_at timestamptz default null,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_location_accuracy double precision default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  shift_id uuid;
  location jsonb;
begin
  if p_photo_taken_at is not null and not isfinite(p_photo_taken_at) then
    raise exception 'The photo capture time is invalid.';
  end if;
  if (p_latitude is null) <> (p_longitude is null) or
     (p_latitude is not null and (p_latitude < -90 or p_latitude > 90 or p_longitude < -180 or p_longitude > 180)) or
     (p_location_accuracy is not null and p_location_accuracy < 0) then
    raise exception 'The device location is invalid.';
  end if;
  location := case when p_latitude is null then null else jsonb_build_object(
    'latitude', p_latitude,
    'longitude', p_longitude,
    'accuracy', p_location_accuracy
  ) end;

  shift_id := public.attendance_mark_shift_at_server_time(p_action, p_request_id);
  if p_action = 'start' then
    update public.shifts
      set start_photo_taken_at = coalesce(start_photo_taken_at, p_photo_taken_at),
          start_location = coalesce(start_location, location)
      where id = shift_id;
  else
    update public.shifts
      set end_photo_taken_at = coalesce(end_photo_taken_at, p_photo_taken_at),
          end_location = coalesce(end_location, location)
      where id = shift_id;
  end if;
  return shift_id;
end;
$$;

revoke all on function public.mark_attendance(text, uuid, timestamptz, double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.mark_attendance(text, uuid, timestamptz, double precision, double precision, double precision) to authenticated;
