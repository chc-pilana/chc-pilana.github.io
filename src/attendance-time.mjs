// Daily totals use IST midnight boundaries; shift tables retain full shift duration.
export function dailyShiftMilliseconds(shift, day, now = Date.now()) {
  const start = Date.parse(`${day}T00:00:00+05:30`)
  const end = Math.min(start + 86_400_000, Number(now))
  return Math.max(0, Math.min(end, shift.ended_at ? Date.parse(shift.ended_at) : end) - Math.max(start, Date.parse(shift.started_at)))
}

export function dailyWorkedMilliseconds(shifts, day, now = Date.now()) {
  return shifts.reduce((total, shift) => total + dailyShiftMilliseconds(shift, day, now), 0)
}
