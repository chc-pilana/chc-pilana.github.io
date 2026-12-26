import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key && import.meta.env.MODE !== 'demo' ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null
export const timeZone = 'Asia/Kolkata'
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' })

export function dayKey(date = new Date()) {
  const parts = Object.fromEntries(dayFormat.formatToParts(new Date(date)).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function bounds(day) {
  const start = new Date(`${day}T00:00:00+05:30`)
  return [start.toISOString(), new Date(start.getTime() + 86_400_000).toISOString()]
}

export function dateLabel(date, locale = 'en-IN') {
  return new Intl.DateTimeFormat(locale, { timeZone, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date))
}

export function timeLabel(date, locale = 'en-IN', seconds = false) {
  return date ? new Intl.DateTimeFormat(locale, { timeZone, hour: 'numeric', minute: '2-digit', second: seconds ? '2-digit' : undefined, hour12: locale !== 'hi-IN' }).format(new Date(date)).toUpperCase() : '—'
}

export function duration(start, end) {
  const minutes = Math.max(0, Math.floor((new Date(end) - new Date(start)) / 60_000))
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

export function initials(name) {
  const parts = name.trim().split(/\s+/)
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  return parts.slice(0, 2).map((part) => segments.segment(part)[Symbol.iterator]().next().value?.segment || '').join('').toUpperCase()
}

export function shiftStatus(shift, reportEnd) {
  return shift.ended_at && shift.ended_at < reportEnd ? 'Completed' : 'On duty'
}

function previewSample() {
  const names = [
    ['Anjali Sharma', 'Nursing'], ['Ravi Kumar', 'Medical'], ['Priya Verma', 'Pharmacy'],
    ['Amit Singh', 'Laboratory'], ['Neha Gupta', 'Administration'], ['Sunita Devi', 'Nursing'],
    ['Manoj Kumar', 'Support Staff'], ['Pooja Yadav', 'Nursing'], ['Deepak Rana', 'Medical'],
    ['Kavita Singh', 'Laboratory'], ['Vikas Sharma', 'Support Staff'], ['Shalini Verma', 'Administration'],
  ]
  const people = names.map(([full_name, department], index) => ({ id: `demo-${index}`, employee_number: index + 2, full_name, department, is_admin: false, active: true, auth_user_id: `demo-auth-${index}` }))
  people.unshift({ id: 'demo-admin', employee_number: 1, full_name: 'Attendance Admin', department: 'Administration', is_admin: true, active: true, auth_user_id: 'demo-auth-admin' })
  const start = new Date(bounds(dayKey())[0]).getTime()
  const elapsed = Date.now() - start
  const first = start + Math.min(8 * 3_600_000, elapsed * 0.24)
  const completed = new Set([0, 3, 5])
  const shifts = people.slice(1, 10).map((person, index) => {
    const time = first + Math.min(index * 420_000, (elapsed * index) / 28)
    return {
      id: `shift-${index}`, employee_id: person.id, started_at: new Date(time).toISOString(),
      ended_at: completed.has(index) ? new Date(Math.min(time + (index === 3 ? 19_500_000 : 21_600_000), start + elapsed * 0.96)).toISOString() : null,
      start_photo: null, end_photo: null,
    }
  })
  return { people, shifts, requests: [], day: dayKey() }
}

const previewKey = 'chc-pilana-preview-v2'

function previewData() {
  const saved = JSON.parse(localStorage.getItem(previewKey) || 'null')
  if (saved?.day === dayKey()) return saved
  const sample = previewSample()
  if (saved) {
    sample.people = saved.people
    sample.shifts = [...sample.shifts.filter((shift) => !saved.shifts.some((savedShift) => savedShift.employee_id === shift.employee_id && !savedShift.ended_at && !savedShift.id.startsWith('shift-'))), ...saved.shifts.filter((shift) => !shift.id.startsWith('shift-'))]
    sample.requests = saved.requests || []
  }
  localStorage.setItem(previewKey, JSON.stringify(sample))
  return sample
}

export function previewProfile(role = 'admin') {
  const id = role === 'employee' ? 'demo-11' : 'demo-admin'
  return previewData().people.find((person) => person.id === id)
}

export async function staffProfile(userId) {
  const [{ data, error }, admin, auth] = await Promise.all([
    supabase.from('employees').select('*').eq('auth_user_id', userId).maybeSingle(),
    supabase.rpc('attendance_is_admin'),
    supabase.auth.getUser(),
  ])
  if (error) throw error
  if (admin.error) throw admin.error
  if (auth.error) throw auth.error
  if (!data?.active) throw Object.assign(new Error('Your staff account is unavailable. Contact your attendance administrator.'), { code: 'staff_unavailable' })
  return { ...data, is_admin: admin.data, must_change_password: auth.data.user?.app_metadata?.must_change_password === true }
}

async function allRows(query) {
  const rows = []
  for (let start = 0; ; start += 500) {
    const { data, error } = await query().range(start, start + 499)
    if (error) throw error
    rows.push(...data)
    if (data.length < 500) return rows
  }
}

export async function readDashboard(profile, day) {
  const [start, end] = bounds(day)
  if (!supabase) {
    const { people, shifts } = previewData()
    const visible = profile.is_admin ? shifts : shifts.filter((shift) => shift.employee_id === profile.id)
    return {
      people: profile.is_admin ? people : [profile],
      shifts: visible.filter((shift) => shift.started_at < end && (!shift.ended_at || shift.ended_at > start || shift.started_at >= start)),
      open: shifts.find((shift) => shift.employee_id === profile.id && !shift.ended_at) || null,
    }
  }
  const [people, admins, shifts, open] = await Promise.all([
    profile.is_admin ? allRows(() => supabase.from('employees').select('*').order('employee_number')) : [profile],
    profile.is_admin ? allRows(() => supabase.from('attendance_admins').select('employee_number').order('employee_number')) : [],
    allRows(() => supabase.from('shifts').select('*').lt('started_at', end).or(`ended_at.is.null,ended_at.gt.${start},started_at.gte.${start}`).order('started_at', { ascending: false }).order('id')),
    supabase.from('shifts').select('*').eq('employee_id', profile.id).is('ended_at', null).maybeSingle(),
  ])
  if (open.error) throw open.error
  const adminNumbers = new Set(admins.map(({ employee_number }) => employee_number))
  return { people: profile.is_admin ? people.map((person) => ({ ...person, is_admin: adminNumbers.has(person.employee_number) })) : people, shifts, open: open.data }
}

export async function readEmployeeShifts(profile, firstDay, nextDay) {
  const [start] = bounds(firstDay)
  const [end] = bounds(nextDay)
  if (!supabase) return previewData().shifts.filter((shift) => shift.employee_id === profile.id && shift.started_at < end && (!shift.ended_at || shift.ended_at > start))
  return allRows(() => supabase.from('shifts').select('*').eq('employee_id', profile.id).lt('started_at', end).or(`ended_at.is.null,ended_at.gt.${start}`).order('started_at').order('id'))
}

export async function getGateLocation() {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('attendance_gate_location')
  if (error) throw error
  return data
}

export async function saveAttendance(profile, action, capture) {
  const { id, blob, preview, takenAt, location } = capture
  if (!supabase) {
    const data = previewData()
    const open = data.shifts.find((shift) => shift.employee_id === profile.id && !shift.ended_at)
    const now = new Date().toISOString()
    if (action === 'start') {
      if (data.shifts.some((shift) => shift.id === id)) return
      if (open) throw new Error('Your shift is already open.')
      data.shifts.push({ id, employee_id: profile.id, started_at: now, ended_at: null, start_photo: preview, start_photo_taken_at: takenAt, start_location: location, start_location_status: location ? 'inside_gate' : 'location_unavailable', end_photo: null })
    } else {
      if (data.shifts.some((shift) => shift.end_request_id === id)) return
      if (!open) throw new Error('You do not have an open shift.')
      Object.assign(open, { ended_at: now, end_photo: preview, end_photo_taken_at: takenAt, end_location: location, end_location_status: location ? 'inside_gate' : 'location_unavailable', end_request_id: id })
    }
    localStorage.setItem(previewKey, JSON.stringify(data))
    return
  }

  const path = `${profile.id}/${id}.jpg`
  const { error: uploadError } = await supabase.storage.from('attendance-photos').upload(path, blob, { contentType: 'image/jpeg' })
  if (uploadError && String(uploadError.statusCode) !== '409' && uploadError.error !== 'Duplicate') throw uploadError
  const { error } = await supabase.rpc('mark_attendance', {
    p_action: action,
    p_request_id: id,
    p_photo_taken_at: takenAt,
    p_latitude: location?.latitude ?? null,
    p_longitude: location?.longitude ?? null,
    p_location_accuracy: location?.accuracy ?? null,
  })
  if (error) throw error
}

const photoCache = new Map()
const photoRequests = new Map()
let photoCacheGeneration = 0
const photoCacheTtl = 60_000
const photoCacheLimit = 50

function evictPhoto(path) {
  const entry = photoCache.get(path)
  if (!entry) return
  clearTimeout(entry.timer)
  URL.revokeObjectURL(entry.url)
  photoCache.delete(path)
}

export function clearPhotoCache() {
  photoCacheGeneration += 1
  photoRequests.clear()
  for (const path of photoCache.keys()) evictPhoto(path)
}

async function loadPhoto(path, generation, expiresAt) {
  const { data, error } = await supabase.storage.from('attendance-photos').createSignedUrl(path, 120)
  if (error) throw error
  const response = await fetch(data.signedUrl, { cache: 'no-store' })
  if (!response.ok) throw new Error('Failed to load photo')
  const blob = await response.blob()
  if (generation !== photoCacheGeneration || Date.now() >= expiresAt) throw new Error('Photo session expired')
  while (photoCache.size >= photoCacheLimit) evictPhoto(photoCache.keys().next().value)
  const url = URL.createObjectURL(blob)
  const timer = setTimeout(() => { if (photoCache.get(path)?.url === url) evictPhoto(path) }, Math.max(0, expiresAt - Date.now()))
  photoCache.set(path, { url, timer, expiresAt })
  return url
}
export async function readPhoto(path, { retry = false } = {}) {
  if (!path || !supabase) return path
  if (retry) evictPhoto(path)
  const cached = photoCache.get(path)
  if (cached && cached.expiresAt > Date.now()) return cached.url; if (cached) evictPhoto(path)
  if (photoRequests.has(path)) return photoRequests.get(path)
  const generation = photoCacheGeneration
  const expiresAt = Date.now() + photoCacheTtl
  const request = loadPhoto(path, generation, expiresAt)
  photoRequests.set(path, request)
  return request.finally(() => { if (photoRequests.get(path) === request) photoRequests.delete(path) })
}
export async function addEmployee(details) {
  if (supabase) {
    const { data, error } = await supabase.rpc('add_attendance_employee', { p_full_name: details.full_name, p_designation: details.department })
    if (error) throw error
    return data
  }
  const data = previewData()
  const employee_number = Math.max(...data.people.map((person) => person.employee_number), 0) + 1
  const employee = { id: crypto.randomUUID(), employee_number, full_name: details.full_name.trim(), department: details.department.trim(), is_admin: false, active: true, auth_user_id: null }
  data.people.push(employee)
  localStorage.setItem(previewKey, JSON.stringify(data))
  return employee
}

export async function activateEmployee(person, password, reset = false) {
  if (supabase) {
    const { error } = await supabase.functions.invoke('create-employee', { body: { employee_number: person.employee_number, password, mode: reset ? 'reset' : 'activate' } })
    if (error) {
      const response = error.context instanceof Response ? await error.context.json().catch(() => null) : null
      throw new Error(response?.error || error.message)
    }
    return
  }
  const data = previewData()
  const employee = data.people.find(({ id }) => id === person.id)
  employee.auth_user_id = `demo-auth-${employee.id}`
  localStorage.setItem(previewKey, JSON.stringify(data))
}

export async function setEmployeeActive(employee, active) {
  if (supabase) {
    const { error } = await supabase.rpc('set_employee_active', { p_employee_id: employee.id, p_active: active })
    if (error) throw error
    return
  }
  const data = previewData()
  if (!active && data.shifts.some((shift) => shift.employee_id === employee.id && !shift.ended_at && !shift.id.startsWith('shift-'))) {
    throw new Error('This employee must end their open shift before deactivation.')
  }
  const person = data.people.find(({ id }) => id === employee.id)
  person.active = active
  localStorage.setItem(previewKey, JSON.stringify(data))
}

export function downloadCsv(rows, day, reportEnd, language) {
  const { t, locale, personName, designation, hours } = language
  const formatCell = (value) => {
    const cell = String(value ?? '')
    const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(cell) ? `'${cell}` : cell
    return `"${safe.replaceAll('"', '""')}"`
  }
  const formatTimestamp = (value, seconds = false) => value ? `${dayKey(value)} ${timeLabel(value, locale, seconds)} IST` : ''
  const lines = [['Employee ID', 'Employee', 'Designation / Post', 'Shift start', 'Shift end', 'Check-in photo time', 'Check-out photo time', 'Check-in location', 'Check-in geofence', 'Check-out location', 'Check-out geofence', 'Completed shift hours', 'Status'].map((label) => t(label))]
  for (const { shift, person } of rows) {
    const end = shiftStatus(shift, reportEnd) === 'Completed' ? shift.ended_at : null
    const locationText = (location) => location ? `${location.latitude},${location.longitude} (${Math.round(location.accuracy)}m)` : 'Unavailable'
    lines.push([person.employee_number, personName(person), designation(person), formatTimestamp(shift.started_at), formatTimestamp(end), formatTimestamp(shift.start_photo_taken_at, true), end ? formatTimestamp(shift.end_photo_taken_at, true) : '', locationText(shift.start_location), shift.start_location_status || 'location_unavailable', locationText(shift.end_location), shift.end_location_status || 'location_unavailable', end ? hours(shift.started_at, end) : '', t(shiftStatus(shift, reportEnd))])
  }
  const href = URL.createObjectURL(new Blob(['\ufeff', lines.map((line) => line.map(formatCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = href
  link.download = `chc-pilana-attendance-${day}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}
