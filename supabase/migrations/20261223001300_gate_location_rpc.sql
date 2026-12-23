create or replace function public.attendance_gate_location()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'latitude', gate_latitude,
    'longitude', gate_longitude,
    'radius_meters', gate_radius_meters
  )
  from public.attendance_settings
  where id;
$$;

revoke all on function public.attendance_gate_location() from public, anon, authenticated;
grant execute on function public.attendance_gate_location() to authenticated;
