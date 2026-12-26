import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, CalendarDays, Camera, Check, ChevronDown, ChevronLeft, ChevronRight,
  CircleCheck, CircleHelp, Clock3, DoorClosed, DoorOpen, Eye, EyeOff, History, LayoutDashboard, ListFilter,
  LogOut, MapPin, Menu, ShieldCheck, UserRound, UserRoundCheck, UserRoundMinus, UsersRound, X,
} from 'lucide-react'
import { bounds, clearPhotoCache, dayKey, downloadCsv, previewProfile, readDashboard, shiftStatus, staffProfile, supabase, timeZone } from './data'
import { employeeLogin, employeeNumber } from '../supabase/functions/_shared/employee-login.mjs'
import { LanguageProvider, PreferenceControls, useLanguage } from './language'
import { employeeFilter, SearchBox } from './employee-search'
import { Avatar, Brand, CampusArt } from './visuals'
import { AccountDialog, CaptureDialog, EmployeeDialog, EmployeeLoginDialog, EmployeeStatusDialog, HelpDialog, PasswordHelpDialog, ShiftDialog } from './dialogs'
import { AdminBreakdown, CalendarPage } from './attendance'
import { dailyWorkedMilliseconds } from './attendance-time.mjs'
import './styles.css'

const links = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'logs', label: 'Attendance logs', icon: History },
  { key: 'calendar', label: 'Presence calendar', icon: CalendarDays },
  { key: 'employees', label: 'Employees', icon: UsersRound },
]
const emptyData = { people: [], shifts: [], open: null }
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '')

function appPath() {
  return window.location.pathname.startsWith(`${basePath}/`)
    ? window.location.pathname.slice(basePath.length) || '/'
    : window.location.pathname
}

function configuredPage(profile) {
  const path = appPath()
  const page = path === '/' ? 'overview' : path.slice(1)
  if (page === 'logs' || (page === 'calendar' && !profile.is_admin) || (page === 'employees' && profile.is_admin)) return page
  return 'overview'
}

function isValidPage(profile) {
  const path = appPath()
  if (path === '/' || path === '/overview') return true
  if (path === '/logs') return true
  if (path === '/calendar') return !profile.is_admin
  if (path === '/employees') return profile.is_admin
  return false
}

function NotFound() {
  const { t } = useLanguage()
  return <main className="not-found-page">
    <div className="not-found-card"><Brand /><span className="not-found-code">404</span><h1>{t('Page not found')}</h1><p>{t('This address is not part of CHC Pilana Staff Attendance.')}</p><button className="button primary" onClick={() => { window.location.assign(`${basePath}/`) }}>{t('Go to Staff Attendance')} <ArrowRight size={18} /></button></div>
  </main>
}

function SignIn({ message, onPreview }) {
  const { t, errorText } = useLanguage()
  const [error, setError] = useState(message)
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const [passwordHelp, setPasswordHelp] = useState(false)
  useEffect(() => { setError(message) }, [message])
  async function login(event) {
    event.preventDefault()
    const { employee, password } = Object.fromEntries(new FormData(event.currentTarget))
    const serial = employeeNumber(employee)
    if (!serial) { setError('Enter your employee ID using digits.'); return }
    setBusy(true)
    setError('')
    try {
      const { error: failure } = await supabase.auth.signInWithPassword({ email: employeeLogin(serial), password })
      if (failure) setError(failure.status === 400 ? 'Check your employee ID and password, then try again.' : failure.message)
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  return <main className="login-layout">
    <div className="login-main">
      <div className="login-header"><Brand /><PreferenceControls /></div>
      <section className="login-form">
        <span className="login-symbol"><ShieldCheck size={27} /></span>
        <h1>{t('Staff sign-in')}</h1><p>{t('Access your CHC Pilana attendance account.')}</p>
        {supabase ? <form className="form" onSubmit={login}>
          <label>{t('Employee ID')}<input name="employee" inputMode="numeric" placeholder="1" autoComplete="username" spellCheck={false} maxLength={16} required /></label>
          <label>{t('Password')}<span className="password-field"><input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required /><button className="icon-button" type="button" aria-label={t(show ? 'Hide password' : 'Show password')} onClick={() => setShow(!show)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></label>
          {error && <p className="form-error" role="alert">{errorText(error)}</p>}
          <button className="button primary" disabled={busy}>{t(busy ? 'Signing in…' : 'Sign in')} <ArrowRight size={18} /></button>
          <button className="text-button forgot-password" type="button" onClick={() => setPasswordHelp(true)}>{t('Forgot password?')}</button>
        </form> : <div className="form"><p className="dialog-copy">{t('Choose a sample account to explore the portal.')}</p><button className="button primary" onClick={() => onPreview('admin')}>{t('Preview as administrator')} <ArrowRight size={18} /></button><button className="button secondary" onClick={() => onPreview('employee')}>{t('Preview as employee')}</button></div>}
      </section>
    </div>
    <aside className="login-art"><div><span><MapPin size={17} /> {t('Community Health Centre')}</span><h2>{t('CHC Pilana')}</h2><p>{t('Staff attendance portal')}</p></div><CampusArt /></aside>
    {passwordHelp && <PasswordHelpDialog onClose={() => setPasswordHelp(false)} />}
  </main>
}

function App() {
  const { t, errorText } = useLanguage()
  const [profile, setProfile] = useState(() => supabase ? null : previewProfile(sessionStorage.getItem('pilana-preview-role') || 'admin'))
  const [pending, setPending] = useState(Boolean(supabase))
  const [message, setMessage] = useState('')
  const [recovery, setRecovery] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!supabase) return undefined
    let alive = true
    let request = 0
    let knownId = null
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      clearPhotoCache()
      const id = session?.user?.id || null
      if (id && id === knownId) return
      knownId = id
      const turn = ++request
      if (!id) { setProfile(null); setRecovery(''); setPending(false); return }
      setMessage('')
      setRecovery('')
      setPending(true)
      setTimeout(async () => {
        if (!alive || turn !== request) return
        try {
          const person = await staffProfile(id)
          if (alive && turn === request) setProfile(person)
        } catch (failure) {
          if (!alive || turn !== request) return
          if (failure.code === 'staff_unavailable') {
            setMessage(failure.message)
            setProfile(null)
            await supabase.auth.signOut({ scope: 'local' })
          } else {
            setRecovery(failure.message)
          }
        } finally {
          if (alive && turn === request) setPending(false)
        }
      }, 0)
    })
    return () => { alive = false; data.subscription.unsubscribe() }
  }, [retry])

  if (typeof window !== 'undefined' && !['/', '/overview', '/logs', '/calendar', '/employees'].includes(appPath())) return <NotFound />
  if (profile && !isValidPage(profile)) return <NotFound />
  if (pending) return <main className="loading-page"><Brand /><p role="status">{t('Opening attendance portal…')}</p></main>
  if (recovery && !profile) return <main className="loading-page"><Brand /><p role="alert">{errorText(recovery)}</p><button className="button primary" onClick={() => { setPending(true); setRetry((value) => value + 1) }}>{t('Retry')}</button></main>
  if (!profile) return <SignIn message={message} onPreview={(role) => { sessionStorage.setItem('pilana-preview-role', role); setProfile(previewProfile(role)) }} />
  return <Portal key={profile.id} profile={profile} onPasswordChanged={() => setProfile((current) => ({ ...current, must_change_password: false }))} onSignOut={async () => {
    if (supabase) {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
    } else {
      sessionStorage.removeItem('pilana-preview-role')
      setProfile(null)
    }
    if (appPath() !== '/') window.history.replaceState({}, '', `${basePath}/`)
  }} />
}

function Sidebar({ profile, page, navigate, open, close, dialog, signOut }) {
  const { t, personName } = useLanguage()
  return <>
    {open && <button className="nav-scrim" aria-label={t('Close navigation')} onClick={close} />}
    <aside className={`sidebar${open ? ' sidebar-open' : ''}`}>
      <div className="sidebar-brand"><Brand /><button className="icon-button sidebar-close" aria-label={t('Close navigation')} onClick={close}><X size={20} /></button></div>
      <div className="nav-group">
        <div className="nav-label">{t('Workspace')}</div>
        <nav aria-label={t('Main navigation')}>
          {links.filter(({ key }) => profile.is_admin ? key !== 'calendar' : key !== 'employees').map(({ key, label, icon: Icon }) => <a key={key} href={key === 'overview' ? `${basePath}/` : `${basePath}/${key}`} onClick={(event) => { event.preventDefault(); navigate(key) }} className={page === key ? 'nav-active' : ''} aria-current={page === key ? 'page' : undefined}><Icon size={19} strokeWidth={1.8} />{t(key === 'logs' && !profile.is_admin ? 'My shifts' : label)}{page === key && <span className="nav-dot" />}</a>)}
        </nav>
      </div>
      <div className="sidebar-bottom">
        <button className="help-link" onClick={() => dialog('help')}><CircleHelp size={19} strokeWidth={1.8} /> {t('Attendance help')}</button>
        <div className="sidebar-account">
          <button className="account-trigger" onClick={() => dialog('account')}><Avatar person={profile} index={1} /><span><strong>{personName(profile)}</strong><small>{profile.is_admin ? t('Administrator') : `#${profile.employee_number}`}</small></span></button>
          <button className="icon-button logout" title={t('Sign out')} aria-label={t('Sign out')} onClick={signOut}><LogOut size={18} /></button>
        </div>
      </div>
    </aside>
  </>
}

function AttendanceHero({ open, ready, setDialog, now }) {
  const { t, time, date, locale } = useLanguage()
  const day = new Intl.DateTimeFormat(locale, { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(now)
  const [clock, period] = time(now).split(' ')
  return <section className="hero" aria-labelledby="mark-attendance">
    <CampusArt />
    <div className="hero-clock"><span><Clock3 size={15} /> {t('India Standard Time')}</span><strong>{clock} {period && <small>{period}</small>}</strong><div>{day}</div></div>
    <div className="hero-content">
      <div className="hero-location"><MapPin size={15} /> {t('CHC Pilana · Main gate')}</div>
      <h2 id="mark-attendance">{t('Mark your attendance')}</h2>
      <p>{t('Take a photo at the hospital gate to start or end your shift.')}</p>
      <div className="hero-actions">
        <button className={`button ${open ? 'hero-inactive' : 'hero-active'}`} aria-describedby="shift-action-state" disabled={!ready || Boolean(open)} onClick={() => setDialog({ action: 'start' })}><DoorOpen size={18} /> {t('Start shift')}</button>
        <button className={`button ${open ? 'hero-active' : 'hero-inactive'}`} aria-describedby="shift-action-state" disabled={!ready || !open} onClick={() => setDialog({ action: 'end' })}><DoorClosed size={18} /> {t('End shift')}</button>
      </div>
      <div id="shift-action-state" className="hero-live">{ready ? open ? <><span />{t('Shift started on {date} at {time} IST. End it before starting another.', { date: date(open.started_at), time: time(open.started_at) })}</> : t('No open shift. Start a shift when you arrive.') : t('Attendance actions are unavailable until records load successfully.')}</div>
    </div>
  </section>
}

function Stats({ data, reportEnd, isAdmin, now, showLogs }) {
  const { t, time, date, hours } = useLanguage()
  const unique = (shifts) => new Set(shifts.map((shift) => shift.employee_id)).size
  const present = unique(data.shifts)
  const onDuty = unique(data.shifts.filter((shift) => shiftStatus(shift, reportEnd) === 'On duty'))
  const completed = data.shifts.filter((shift) => shiftStatus(shift, reportEnd) === 'Completed')
  const checkedIn = new Set(data.shifts.map((shift) => shift.employee_id))
  const missing = data.people.filter((person) => person.active && !checkedIn.has(person.id)).length
  const millis = dailyWorkedMilliseconds(data.shifts, dayKey(now), now)
  const cards = isAdmin ? [
    ['Present today', present, 'Staff with shifts overlapping today', UserRoundCheck, 'blue'],
    ['On duty', onDuty, 'Staff with an open shift', Clock3, 'amber'],
    ['Completed shifts', completed.length, 'Shifts checked out today', CircleCheck, 'teal'],
    ['No check-in', missing, 'Active employees with no shift', UserRoundMinus, 'rose'],
  ] : [
    ['Shift status', t(data.open ? 'On duty' : 'Off duty'), data.open ? t('Since {date} at {time} IST', { date: date(data.open.started_at), time: time(data.open.started_at) }) : 'No open shift', Clock3, 'blue'],
    ['Completed shifts', completed.length, 'Shifts checked out today', CircleCheck, 'teal'],
    ['Hours worked today', hours(0, millis), 'Time worked since midnight IST', History, 'amber'],
  ]
  return <section className={`stats${isAdmin ? '' : ' personalized-stats'}`} aria-label={t('Today’s attendance summary')}>
    {cards.map(([label, value, detail, Icon, tone], index) => {
      const interactive = isAdmin && index < 3
      const Element = interactive ? 'button' : 'article'
      return <Element className="stat" key={label} onClick={interactive ? () => showLogs(['all', 'On duty', 'Completed'][index]) : undefined}><div className="stat-top"><span className={`stat-icon ${tone}`}><Icon size={20} strokeWidth={1.9} /></span><span>{t(label)}</span>{interactive && <ArrowRight className="stat-arrow" size={14} />}</div><strong>{value}</strong><p>{t(detail)}</p></Element>
    })}
  </section>
}

function Status({ value }) {
  const { t } = useLanguage()
  return <span className={`status ${['Completed', 'Active'].includes(value) ? 'status-green' : ['On duty', 'Login pending'].includes(value) ? 'status-amber' : 'status-neutral'}`}><span />{t(value)}</span>
}

function AttendanceTable({ rows, isAdmin, reportEnd, now, select, loading }) {
  const { t, time, date, hours, personName, designation } = useLanguage()
  return <div className="table-wrap" tabIndex={0} role="region" aria-label={t('Shift records')}><table>
    <thead><tr>{isAdmin && <th scope="col">{t('Employee')}</th>}<th scope="col">{t('Check-in')}</th><th scope="col">{t('Check-out')}</th><th scope="col">{t('Shift hours')}</th><th scope="col">{t('Status')}</th><th scope="col" className="table-photo">{t('Photos')}</th></tr></thead>
    <tbody>{rows.map(({ shift, person }, index) => {
      const status = shiftStatus(shift, reportEnd)
      const end = status === 'Completed' ? shift.ended_at : null
      return <tr key={shift.id}>
        {isAdmin && <td><div className="employee-cell"><Avatar person={person} index={index} /><div><strong>{personName(person)}</strong><small>#{person.employee_number} · {designation(person)}</small></div></div></td>}
        <td>{time(shift.started_at)}{dayKey(shift.started_at) !== dayKey(new Date(reportEnd).getTime() - 1) && <small>{date(shift.started_at)}</small>}</td>
        <td className={end ? '' : 'muted'}>{time(end)}{end && dayKey(end) !== dayKey(shift.started_at) && <small>{date(end)}</small>}</td>
        <td className="hours">{hours(shift.started_at, end || Math.min(now.getTime(), new Date(reportEnd).getTime()))}</td>
        <td><Status value={status} />{[shift.start_location_status, shift.end_location_status].includes('outside_gate') && <small className="location-alert">{t('Outside 500 m gate area')}</small>}{[shift.start_location_status, shift.end_location_status].includes('location_unavailable') && <small className="location-alert">{t('Location unavailable')}</small>}</td>
        <td className="table-photo"><button className="icon-button photo-button" aria-label={t('View shift photos for {name}', { name: personName(person) })} title={t('View shift photos')} onClick={() => select({ shift, person })}><Camera size={18} strokeWidth={1.75} /></button></td>
      </tr>
    })}</tbody>
  </table>{!rows.length && <div className="empty-state"><CalendarDays size={28} /><strong>{t(loading ? 'Loading attendance…' : 'No attendance records')}</strong>{!loading && <p>{t('Try a different date or filter, or check back after a shift is marked.')}</p>}</div>}</div>
}

function Pager({ page, total, size, change, noun = 'records' }) {
  const { t } = useLanguage()
  return <div className="pagination"><span>{total ? t('Showing {first}–{last} of {total} {noun}', { first: page * size + 1, last: Math.min((page + 1) * size, total), total, noun: t(noun) }) : `0 ${t(noun)}`}</span><div><button className="icon-button" aria-label={t('Previous page')} disabled={page === 0} onClick={() => change(page - 1)}><ChevronLeft size={18} /></button><button className="icon-button" aria-label={t('Next page')} disabled={(page + 1) * size >= total} onClick={() => change(page + 1)}><ChevronRight size={18} /></button></div></div>
}

function EmployeeTable({ people, select }) {
  const { t, personName, designation } = useLanguage()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const filtered = people.filter(employeeFilter(search)).sort((a, b) => a.employee_number - b.employee_number)
  const current = Math.min(page, Math.max(0, Math.ceil(filtered.length / 10) - 1))
  return <section className="panel">
    <header className="panel-header"><div><h2>{t('Staff directory')}</h2><p>{t('{count} staff records', { count: people.length })}</p></div><SearchBox value={search} change={(value) => { setSearch(value); setPage(0) }} /></header>
    <div className="table-wrap" tabIndex={0} role="region" aria-label={t('Staff directory')}><table><thead><tr>{['Employee ID', 'Employee', 'Designation / Post', 'Role', 'Status', 'Action'].map((label) => <th key={label} scope="col">{t(label)}</th>)}</tr></thead>
      <tbody>{filtered.slice(current * 10, (current + 1) * 10).map((person, index) => <tr key={person.id}>
        <td className="hours">{person.employee_number}</td><td><div className="employee-cell"><Avatar person={person} index={index} /><strong>{personName(person)}</strong></div></td><td>{designation(person)}</td><td>{t(person.is_admin ? 'Administrator' : 'Employee')}</td>
        <td><Status value={!person.active ? 'Inactive' : person.auth_user_id ? 'Active' : 'Login pending'} /></td>
        <td><div className="staff-actions">{person.active && !person.auth_user_id && <button className="button secondary" onClick={() => select({ login: person })}>{t('Set up login')}</button>}{person.active && person.auth_user_id && !person.is_admin && <button className="button secondary" onClick={() => select({ login: person, reset: true })}>{t('Reset password')}</button>}{!person.is_admin && <button className={`button ${person.active ? 'danger-outline' : 'secondary'}`} onClick={() => select({ status: person })}>{t(person.active ? 'Deactivate' : 'Reactivate')}</button>}{person.is_admin && person.auth_user_id && '—'}</div></td>
      </tr>)}</tbody>
    </table>{!filtered.length && <div className="empty-state"><UsersRound size={27} /><strong>{t('No employees found')}</strong><p>{t('Try a different name, employee ID, or designation.')}</p></div>}</div>
    <Pager page={current} total={filtered.length} size={10} change={setPage} noun="employees" />
  </section>
}

function Portal({ profile, onSignOut, onPasswordChanged }) {
  const language = useLanguage()
  const { t, errorText, locale, date } = language
  const [page, setPage] = useState(() => configuredPage(profile))
  const [dialog, setDialog] = useState(null)
  const [navOpen, setNavOpen] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [selectedDay, setSelectedDay] = useState(dayKey)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [tablePage, setTablePage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState(emptyData)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const isAdmin = profile.is_admin
  const today = dayKey(now)
  const isOverview = page === 'overview'
  const isLogs = page === 'logs'
  const showAttendance = isOverview || isLogs
  const day = page === 'logs' ? selectedDay : today
  const [, reportEnd] = bounds(day)

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    const updatePage = () => { setPage(configuredPage(profile)); setTablePage(0); setNavOpen(false) }
    window.addEventListener('popstate', updatePage)
    return () => { clearInterval(timer); window.removeEventListener('popstate', updatePage) }
  }, [profile])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    readDashboard(profile, day).then((next) => { if (active) setData(next) }).catch((failure) => { if (active) { setData(emptyData); setError(failure.message) } }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [profile, day, refresh])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  function navigate(next) {
    window.history.pushState({}, '', next === 'overview' ? `${basePath}/` : `${basePath}/${next}`)
    setPage(next)
    setTablePage(0)
    setNavOpen(false)
    window.scrollTo(0, 0)
  }

  function saved(message, employee, passwordChanged = false) {
    setDialog(employee ? { login: employee, autoStart: true } : null)
    if (passwordChanged) onPasswordChanged()
    setToast(message)
    setRefresh((value) => value + 1)
  }

  const peopleById = new Map(data.people.map((person) => [person.id, person]))
  const matchesEmployee = employeeFilter(search)
  const rows = data.shifts.map((shift) => ({ shift, person: peopleById.get(shift.employee_id) })).filter(({ shift, person }) => {
    if (!person) return false
    return matchesEmployee(person) && (statusFilter === 'all' || shiftStatus(shift, reportEnd) === statusFilter)
  }).sort((a, b) => isOverview ? a.shift.started_at.localeCompare(b.shift.started_at) : b.shift.started_at.localeCompare(a.shift.started_at))
  const currentPage = Math.min(tablePage, Math.max(0, Math.ceil(rows.length / 10) - 1))
  const visibleRows = isOverview ? rows.slice(0, 5) : rows.slice(currentPage * 10, (currentPage + 1) * 10)
  const todayLabel = new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(now)
  const attendanceTitle = isAdmin ? 'Attendance logs' : 'My shifts'
  const titles = { overview: 'Attendance overview', logs: attendanceTitle, employees: 'Employees', calendar: 'Presence calendar' }
  const subtitles = { overview: isAdmin ? 'Track daily attendance and shift activity across CHC Pilana.' : 'Mark your shift and keep track of your hours at CHC Pilana.', logs: 'Review check-ins, check-outs, and recorded shift hours.', employees: 'Manage staff accounts and attendance access.', calendar: 'See the days you were present and review your shifts.' }

  function showLogs(status = 'all', date = today) {
    setSelectedDay(date)
    setStatusFilter(status)
    setSearch('')
    navigate('logs')
  }

  return <div className="app-shell">
    <Sidebar profile={profile} page={page} navigate={navigate} open={navOpen} close={() => setNavOpen(false)} dialog={(next) => { setDialog(next); setNavOpen(false) }} signOut={() => onSignOut().catch((failure) => setError(failure.message))} />
    <div className="app-main">
      <header className="topbar"><div><button className="icon-button nav-toggle" aria-label={t('Open navigation')} aria-expanded={navOpen} onClick={() => setNavOpen(true)}><Menu size={23} /></button><span className="topbar-title">{t(isOverview ? 'Overview' : titles[page])}</span></div><div className="topbar-right">{!supabase && <span className="demo-tag"><span /> {t('Demo workspace')}</span>}<span className="topbar-date"><CalendarDays size={16} /> {todayLabel}</span><PreferenceControls /></div></header>
      <main className="workspace" id="main-content">
        <div className="page-heading"><div><h1>{t(titles[page])}</h1><p>{t(subtitles[page])}</p></div>
          {page === 'employees' && <button className="button primary header-action" onClick={() => setDialog('add')}><UserRound size={17} /> {t('Add employee')}</button>}
          {isLogs && isAdmin && <button className="button secondary header-action" disabled={!rows.length || loading} onClick={() => downloadCsv(rows, day, reportEnd, language)}><ArrowDownToLine size={17} /> {t('Export CSV')}</button>}
          {isOverview && <button className="button secondary header-action" onClick={() => showLogs()}><CalendarDays size={17} /> {t(isAdmin ? 'View attendance' : 'My shifts')}</button>}
        </div>
        {profile.must_change_password && <div className="password-warning" role="alert"><span>{t('You are using a temporary password. Set a new password to secure your account.')}</span><button className="text-button" onClick={() => setDialog('account')}>{t('Set new password')}</button></div>}
        {error && <div className="notice-error" role="alert"><span>{errorText(error)}</span><button className="text-button" onClick={() => setRefresh((value) => value + 1)}>{t('Retry')}</button></div>}
        {isOverview && <><AttendanceHero open={data.open} ready={!loading && !error} setDialog={setDialog} now={now} /><Stats data={data} reportEnd={reportEnd} isAdmin={isAdmin} now={now} showLogs={showLogs} /></>}
        {page === 'employees' && <EmployeeTable people={data.people} select={setDialog} />}
        {page === 'calendar' && <CalendarPage profile={profile} refresh={refresh} showDay={(date) => showLogs('all', date)} />}
        {showAttendance && <section className="panel attendance-panel" aria-label={t(isOverview ? 'Today’s attendance' : 'Shift records')}>
          <header className="panel-header"><div><h2>{t(isOverview ? 'Today’s attendance' : 'Shift records')}</h2><p>{t('Shifts overlapping {date} · IST', { date: date(`${day}T12:00:00+05:30`) })}</p><p>{t('Includes overnight shifts. Shift hours run from check-in to check-out, or up to the end of the selected day. Daily totals count only time within that day.')}</p></div>{isOverview && <button className="text-button panel-link" onClick={() => showLogs()}>{t(isAdmin ? 'View all logs' : 'My shifts')} <ArrowRight size={16} /></button>}</header>
          <div className="filters">
            {isAdmin && <SearchBox value={search} change={(value) => { setSearch(value); setTablePage(0) }} />}
            <div className="filter-group">
              {!isOverview && <label className="date-field"><input type="date" aria-label={t('Attendance date')} value={selectedDay} max={today} onChange={(event) => { if (event.target.value && event.target.value <= today) { setSelectedDay(event.target.value); setTablePage(0) } }} /></label>}
              <label className="select-box"><ListFilter size={16} /><select aria-label={t('Filter shift status')} value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setTablePage(0) }}><option value="all">{t('All statuses')}</option><option value="On duty">{t('On duty')}</option><option value="Completed">{t('Completed')}</option></select><ChevronDown size={14} /></label>
            </div>
          </div>
          <AttendanceTable rows={loading ? [] : visibleRows} isAdmin={isAdmin} reportEnd={reportEnd} now={now} select={setDialog} loading={loading} />
          {isOverview ? <div className="pagination"><span>{t(rows.length > 5 ? 'Showing 5 of {total} records' : rows.length === 1 ? '{count} record' : '{count} records', { total: rows.length, count: rows.length })}</span><span>{t('All times in IST')}</span></div> : <Pager page={currentPage} total={rows.length} size={10} change={setTablePage} />}
        </section>}
        {isOverview && isAdmin && <AdminBreakdown people={data.people} shifts={data.shifts} today={today} now={now} />}
        <footer className="page-footer"><span>{t('CHC Pilana · Staff Attendance')}</span>{!isOverview && <button className="text-button" onClick={() => navigate('overview')}><ArrowLeft size={15} /> {t('Back to overview')}</button>}</footer>
      </main>
    </div>
    {dialog?.action && <CaptureDialog action={dialog.action} profile={profile} onClose={() => setDialog(null)} onSaved={saved} />}
    {dialog?.shift && <ShiftDialog shift={dialog.shift} person={dialog.person} onClose={() => setDialog(null)} />}
    {dialog?.status && <EmployeeStatusDialog person={dialog.status} onClose={() => setDialog(null)} onSaved={saved} />}
    {dialog?.login && <EmployeeLoginDialog person={dialog.login} autoStart={dialog.autoStart} reset={dialog.reset} onClose={() => setDialog(null)} onSaved={saved} />}
    {dialog === 'add' && <EmployeeDialog onClose={() => setDialog(null)} onSaved={saved} />}
    {dialog === 'account' && <AccountDialog profile={profile} onClose={() => setDialog(null)} onSaved={saved} />}
    {dialog === 'help' && <HelpDialog onClose={() => setDialog(null)} />}
    {toast && <div className="toast" role="status"><CircleCheck size={22} /><span>{toast}</span><button className="icon-button" aria-label={t('Dismiss message')} onClick={() => setToast('')}><Check size={18} /></button></div>}
  </div>
}

createRoot(document.getElementById('root')).render(<LanguageProvider><App /></LanguageProvider>)
