import React, { useEffect, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, Clock3, UsersRound } from 'lucide-react'
import { bounds, dayKey, readEmployeeShifts, timeZone } from './data'
import { useLanguage } from './language'
import { Avatar } from './visuals'
import { employeeFilter, SearchBox } from './employee-search'

export function CalendarPage({ profile, refresh, showDay }) {
  const { t, date, time, locale, hours, errorText } = useLanguage()
  const today = dayKey()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState(today)
  const [state, setState] = useState({ shifts: [], loading: true, error: '' })
  const [year, monthNumber] = month.split('-').map(Number)
  const firstDay = `${month}-01`
  const nextDay = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10)
  const precedingDays = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  const label = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone }).format(new Date(`${firstDay}T12:00:00+05:30`))
  const weekdays = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short' }).format(new Date(Date.UTC(2024, 0, index + 1, 8))))

  useEffect(() => {
    let active = true
    setState({ shifts: [], loading: true, error: '' })
    readEmployeeShifts(profile, firstDay, nextDay).then((shifts) => { if (active) setState({ shifts, loading: false, error: '' }) }).catch((failure) => { if (active) setState({ shifts: [], loading: false, error: failure.message }) })
    return () => { active = false }
  }, [profile, firstDay, nextDay, refresh])

  function move(delta) {
    const target = new Date(Date.UTC(year, monthNumber - 1 + delta, 1)).toISOString().slice(0, 10)
    setMonth(target.slice(0, 7))
    setSelected(target.slice(0, 7) === today.slice(0, 7) ? today : target)
  }

  function shiftsOn(day) {
    const [start, end] = bounds(day)
    return state.shifts.filter((shift) => shift.started_at < end && (!shift.ended_at || shift.ended_at > start))
  }

  const dates = Array.from({ length: days }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`)
  const present = new Set(dates.filter((day) => day <= today && shiftsOn(day).length))
  const selectedShifts = shiftsOn(selected)
  return <div className="calendar-layout">
    <section className="panel calendar-panel" aria-label={t('Presence calendar')}>
      <header className="panel-header"><div><h2>{label}</h2><p>{state.loading ? t('Loading attendance…') : t('{count} days present', { count: present.size })}</p></div><div className="calendar-nav"><button className="icon-button" aria-label={t('Previous month')} onClick={() => move(-1)}><ChevronLeft size={19} /></button><button className="icon-button" aria-label={t('Next month')} disabled={nextDay > today} onClick={() => move(1)}><ChevronRight size={19} /></button></div></header>
      <div className="calendar-grid">{weekdays.map((day, index) => <span className="calendar-weekday" key={index}>{day}</span>)}
        {Array.from({ length: precedingDays }, (_, index) => <span aria-hidden="true" key={`placeholder-${index}`} />)}
        {dates.map((day, index) => <button key={day} className={present.has(day) ? 'calendar-present' : ''} type="button" disabled={day > today} aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined} aria-label={`${date(`${day}T12:00:00+05:30`)}${present.has(day) ? `, ${t('Present')}` : ''}`} onClick={() => setSelected(day)}>{index + 1}{present.has(day) && <span />}</button>)}
      </div>
      <p className="calendar-legend"><span /> {t('Present')}</p>
    </section>
    <section className="panel calendar-day-panel"><header className="panel-header"><div><h2>{date(`${selected}T12:00:00+05:30`)}</h2><p>{t('Shift records')}</p></div></header>
      {state.error ? <p className="request-message" role="alert">{errorText(state.error)}</p> : state.loading ? <p className="request-message" role="status">{t('Loading attendance…')}</p> : !selectedShifts.length ? <p className="request-message">{t('No attendance records')}</p> : <ul className="calendar-shifts">{selectedShifts.map((shift) => <li key={shift.id}><Clock3 size={18} /><div><strong>{time(shift.started_at)} – {time(shift.ended_at)}</strong><small>{shift.ended_at ? hours(shift.started_at, shift.ended_at) : t('On duty')}</small></div></li>)}</ul>}
      <button type="button" className="text-button request-message" onClick={() => showDay(selected)}>{t('View shifts for this day')} <ArrowRight size={16} /></button>
    </section>
  </div>
}

export function AdminBreakdown({ people, shifts, today, now }) {
  const { t, personName, designation, hours } = useLanguage()
  const [section, setSection] = useState('hours')
  const [search, setSearch] = useState('')
  const [start, end] = bounds(today)
  const min = Date.parse(start)
  const max = Math.min(Date.parse(end), now.getTime())
  const byPerson = new Map()
  for (const shift of shifts) {
    const duration = Math.min(max, shift.ended_at ? Date.parse(shift.ended_at) : max) - Math.max(min, Date.parse(shift.started_at))
    byPerson.set(shift.employee_id, (byPerson.get(shift.employee_id) || 0) + Math.max(0, duration))
  }
  const workers = people.filter((person) => byPerson.has(person.id)).sort((a, b) => byPerson.get(b.id) - byPerson.get(a.id))
  const missing = people.filter((person) => person.active && !byPerson.has(person.id))
  const total = Array.from(byPerson.values()).reduce((sum, value) => sum + value, 0)
  const rows = (section === 'hours' ? workers : missing).filter(employeeFilter(search))
  return <section className="panel admin-breakdown" aria-label={t('Team attendance breakdown')}>
    <header className="panel-header"><div><h2>{t('Team attendance breakdown')}</h2><p>{t('{hours} worked today across all staff', { hours: hours(0, total) })}</p></div></header>
    <div className="filters">
      <div className="breakdown-tabs">
        <button type="button" className={`button ${section === 'hours' ? 'primary' : 'secondary'}`} aria-pressed={section === 'hours'} onClick={() => setSection('hours')}><Clock3 size={17} /> {t('Hours by employee')}</button>
        <button type="button" className={`button ${section === 'missing' ? 'primary' : 'secondary'}`} aria-pressed={section === 'missing'} onClick={() => setSection('missing')}><UsersRound size={17} /> {t('No check-in')}</button>
      </div>
      <SearchBox value={search} change={setSearch} label="Search by name, ID or designation" />
    </div>
    {rows.length ? <ul className="breakdown-list">
      {rows.map((person) => <li key={person.id} className="employee-cell">
        <Avatar person={person} />
        <div><strong>{personName(person)}</strong><small>#{person.employee_number} · {designation(person)}</small></div>
        {section === 'hours' && <span className="hours">{hours(0, byPerson.get(person.id))}</span>}
      </li>)}
    </ul> : <div className="empty-state" role="status">
      {search.trim() ? <><strong>{t('No employees found')}</strong><p>{t('Try a different name, employee ID, or designation.')}</p></> :
        <strong>{t(section === 'hours' ? 'No attendance records' : 'All active employees have checked in.')}</strong>}
    </div>}
  </section>
}

