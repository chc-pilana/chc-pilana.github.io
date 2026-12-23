drop function if exists public.submit_attendance_request(timestamptz, timestamptz, text, uuid);
drop function if exists public.review_attendance_request(uuid, text, text);
drop table if exists public.attendance_requests;
