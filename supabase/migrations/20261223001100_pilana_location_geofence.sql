create table public.attendance_settings (
  id boolean primary key default true check (id),
  gate_latitude double precision not null check (gate_latitude between -90 and 90),
  gate_longitude double precision not null check (gate_longitude between -180 and 180),
  gate_radius_meters double precision not null check (gate_radius_meters > 0),
  updated_at timestamptz not null default clock_timestamp()
);

insert into public.attendance_settings (gate_latitude, gate_longitude, gate_radius_meters)
values (28.937496967522982, 77.36707022904042, 500);

alter table public.attendance_settings enable row level security;
revoke all on public.attendance_settings from public, anon, authenticated;

alter table public.shifts
  add column start_location_status text,
  add column end_location_status text,
  add constraint shifts_location_status_check check (
    start_location_status is null or start_location_status in ('inside_gate', 'outside_gate', 'location_unavailable')
  ),
  add constraint shifts_end_location_status_check check (
    end_location_status is null or end_location_status in ('inside_gate', 'outside_gate', 'location_unavailable')
  );

create or replace function public.mark_attendance(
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
  location_status text := 'location_unavailable';
  gate_latitude double precision;
  gate_longitude double precision;
  gate_radius_meters double precision;
  distance_m double precision;
begin
  select settings.gate_latitude, settings.gate_longitude, settings.gate_radius_meters
    into gate_latitude, gate_longitude, gate_radius_meters
    from public.attendance_settings settings
    where settings.id
    limit 1;
  if gate_latitude is null then
    raise exception 'The CHC Pilana gate location is not configured.';
  end if;
  if p_photo_taken_at is not null and not isfinite(p_photo_taken_at) then
    raise exception 'The photo capture time is invalid.';
  end if;
  if (p_latitude is null) <> (p_longitude is null) or
     (p_latitude is not null and (p_latitude < -90 or p_latitude > 90 or p_longitude < -180 or p_longitude > 180)) or
     (p_location_accuracy is not null and p_location_accuracy < 0) then
    raise exception 'The device location is invalid.';
  end if;

  if p_latitude is not null then
    location := jsonb_build_object(
      'latitude', p_latitude,
      'longitude', p_longitude,
      'accuracy', p_location_accuracy
    );
    distance_m := 6371000 * 2 * asin(
      sqrt(
        power(sin(radians(p_latitude - gate_latitude) / 2), 2)
        + cos(radians(gate_latitude)) * cos(radians(p_latitude))
        * power(sin(radians(p_longitude - gate_longitude) / 2), 2)
      )
    );
    location_status := case when distance_m <= gate_radius_meters then 'inside_gate' else 'outside_gate' end;
  end if;

  shift_id := public.attendance_mark_shift_at_server_time(p_action, p_request_id);
  if p_action = 'start' then
    update public.shifts
      set start_photo_taken_at = coalesce(start_photo_taken_at, p_photo_taken_at),
          start_location = coalesce(start_location, location),
          start_location_status = coalesce(start_location_status, location_status)
      where id = shift_id;
  else
    update public.shifts
      set end_photo_taken_at = coalesce(end_photo_taken_at, p_photo_taken_at),
          end_location = coalesce(end_location, location),
          end_location_status = coalesce(end_location_status, location_status)
      where id = shift_id;
  end if;
  return shift_id;
end;
$$;

revoke all on function public.mark_attendance(text, uuid, timestamptz, double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.mark_attendance(text, uuid, timestamptz, double precision, double precision, double precision) to authenticated;
