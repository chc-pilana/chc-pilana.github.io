import React, { useEffect, useRef, useState } from 'react'
import { Camera, CircleHelp, Image, LockKeyhole, RotateCcw } from 'lucide-react'
import { activateEmployee, addEmployee, getGateLocation, readPhoto, saveAttendance, setEmployeeActive, supabase } from './data'
import { makeStaffPassword } from '../supabase/functions/_shared/employee-login.mjs'
import { useLanguage } from './language'
import { hindiDesignation, hindiName } from './hindi-text'
import { Dialog, drawCampus } from './visuals'

function locationDistanceMeters(a, b) {
  const radians = (value) => value * Math.PI / 180
  const latitude = radians(a.latitude - b.latitude)
  const longitude = radians(a.longitude - b.longitude)
  const arc = Math.sin(latitude / 2) ** 2
    + Math.cos(radians(b.latitude)) * Math.cos(radians(a.latitude)) * Math.sin(longitude / 2) ** 2
  return 6_371_000 * 2 * Math.asin(Math.sqrt(arc))
}

export function CaptureDialog({ action, profile, onClose, onSaved }) {
  const { t, errorText, time, date } = useLanguage()
  const [stream, setStream] = useState(null)
  const [facing, setFacing] = useState('user')
  const [opening, setOpening] = useState(false)
  const [ready, setReady] = useState(false)
  const [encoding, setEncoding] = useState(false)
  const [capture, setCapture] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const video = useRef(null)
  const activeStream = useRef(null)
  const mounted = useRef(true)
  const opened = useRef(false)
  const title = action === 'start' ? 'Start shift' : 'End shift'

  useEffect(() => () => {
    mounted.current = false
    activeStream.current?.getTracks().forEach((track) => track.stop())
  }, [])

  useEffect(() => {
    if (!opened.current) {
      opened.current = true
      openCamera()
    }
  }, [])

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream
  }, [stream, capture])

  async function openCamera(mode = facing) {
    setError('')
    setReady(false)
    setOpening(true)
    activeStream.current?.getTracks().forEach((track) => track.stop())
    activeStream.current = null
    setStream(null)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Use HTTPS or localhost to open the camera.')
      const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      if (!mounted.current) {
        next.getTracks().forEach((track) => track.stop())
        return
      }
      activeStream.current = next
      setFacing(mode)
      setStream(next)
    } catch (failure) {
      if (!mounted.current) return
      const message = failure.name === 'NotAllowedError' ? 'Allow camera access in your browser settings, then try again.' : failure.name === 'NotFoundError' ? 'No camera was found. Connect a camera or open this page on your phone.' : failure.message
      setError(message)
    } finally {
      if (mounted.current) setOpening(false)
    }
  }

  function takePhoto(sample = false) {
    const camera = video.current
    if (!sample && !camera?.videoWidth) return
    const takenAt = new Date().toISOString()
    setEncoding(true)
    const location = navigator.geolocation && !sample
      ? new Promise((resolve) => navigator.geolocation.getCurrentPosition(
          (position) => resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
        ))
      : Promise.resolve(null)
    const canvas = document.createElement('canvas')
    const scale = sample ? 1 : Math.min(1, 960 / Math.max(camera.videoWidth, camera.videoHeight))
    canvas.width = sample ? 510 : Math.round(camera.videoWidth * scale)
    canvas.height = sample ? 245 : Math.round(camera.videoHeight * scale)
    const context = canvas.getContext('2d')
    if (sample) drawCampus(context, canvas.width, canvas.height, t('Demo image'))
    else context.drawImage(camera, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(async (blob) => {
      if (!mounted.current) return
      setEncoding(false)
      if (!blob) { setError('The camera could not make a photo. Try again.'); return }
      const position = await location
      let geofence = null
      if (position) {
        try {
          const gate = await getGateLocation()
          if (gate) {
            const distance = locationDistanceMeters(position, gate)
            geofence = { inside: distance <= gate.radius_meters, distance: Math.round(distance), radius: gate.radius_meters }
          }
        } catch {
          geofence = null
        }
      }
      setCapture({ id: crypto.randomUUID(), blob, preview: canvas.toDataURL('image/jpeg', .8), takenAt, location: position ? { ...position, geofence } : null })
      setError('')
      setReady(false)
      activeStream.current?.getTracks().forEach((track) => track.stop())
      activeStream.current = null
      setStream(null)
    }, 'image/jpeg', .8)
  }

  async function confirm() {
    setBusy(true)
    setError('')
    try {
      await saveAttendance(profile, action, capture)
      onSaved(t(action === 'start' ? 'Shift started. Your check-in photo is saved.' : 'Shift ended. Your check-out photo is saved.'))
    } catch (failure) {
      setError(failure.message || 'The attendance record could not be saved. Try again.')
      setBusy(false)
    }
  }

  return <Dialog title={t(title)} onClose={onClose} locked={busy} fullScreen>
    <p className="dialog-copy">{t(action === 'start' ? 'Take a photo at the hospital gate to record your check-in.' : 'Take a photo at the hospital gate to record your check-out.')}</p>
    <div className={`capture-view${capture ? ' capture-view-review' : ''}`}>
      {capture ? <img src={capture.preview} alt={t('Your captured attendance photo')} /> : stream ? <video ref={video} autoPlay muted playsInline onPlaying={() => setReady(true)} /> : <div className="camera-placeholder"><Camera size={35} /><span>{t('Camera preview')}</span></div>}
    </div>
    {capture && <p className="capture-timestamp">{t('Photo taken at {time} IST on {date}', { time: time(capture.takenAt, true), date: date(capture.takenAt) })}</p>}
    {capture && (capture.location?.geofence?.inside
      ? <p className="capture-location">{t('Location inside 500 m gate area · accuracy {meters} m', { meters: Math.round(capture.location.accuracy) })}</p>
      : capture.location?.geofence
        ? <p className="capture-location capture-location-danger">{t('You are outside the 500 m gate range · {meters} m away', { meters: capture.location.geofence.distance })}</p>
        : <p className="capture-location">{capture.location ? t('Location captured · accuracy {meters} m', { meters: Math.round(capture.location.accuracy) }) : t('Location unavailable · flag for review')}</p>)}
    {error && <p className="form-error" role="alert">{errorText(error)}</p>}
    <div className="dialog-actions capture-actions">
      {capture ? <><button className="button secondary" disabled={busy} onClick={() => { setCapture(null); setError(''); openCamera() }}><RotateCcw size={16} /> {t('Retake')}</button><button className="button primary" disabled={busy} onClick={confirm}>{t(busy ? 'Saving…' : action === 'start' ? 'Confirm check-in' : 'Confirm check-out')}</button></> : <>
        {!supabase && <button className="button secondary" disabled={opening || encoding} onClick={() => takePhoto(true)}><Image size={16} /> {t('Use demo photo')}</button>}
        {stream && <button className="button secondary" disabled={opening || encoding} onClick={() => openCamera(facing === 'user' ? 'environment' : 'user')}>{t('Switch camera')}</button>}
        {stream ? <button className="button primary" disabled={!ready || encoding} onClick={() => takePhoto()}><Camera size={17} /> {t('Take photo')}</button> : opening ? <button className="button primary" disabled><Camera size={17} /> {t('Opening…')}</button> : error ? <button className="button primary" disabled={encoding} onClick={() => openCamera()}><Camera size={17} /> {t('Try camera again')}</button> : null}
      </>}
    </div>
  </Dialog>
}

function RecordPhoto({ path, label, missing }) {
  const { t } = useLanguage()
  const [attempt, setAttempt] = useState(0)
  const [photo, setPhoto] = useState({ status: 'loading', url: null })
  useEffect(() => {
    if (!path) return
    let active = true
    setPhoto({ status: 'loading', url: null })
    readPhoto(path, { retry: attempt > 0 }).then((url) => {
      if (active) setPhoto({ status: url ? 'loading' : 'error', url })
    }).catch(() => { if (active) setPhoto({ status: 'error', url: null }) })
    return () => { active = false }
  }, [path, attempt])
  const loading = Boolean(path) && photo.status === 'loading'
  return <div className="record-photo" aria-busy={loading}>
    {path && photo.url && photo.status !== 'error' && <img key={`${path}-${attempt}`} src={photo.url} alt={t('{label} photo', { label: t(label) })} className={loading ? 'photo-loading' : ''} onLoad={() => setPhoto((current) => ({ ...current, status: 'ready' }))} onError={() => setPhoto({ status: 'error', url: null })} />}
    {(!path || photo.status !== 'ready') && <div className="photo-feedback" role={photo.status === 'error' ? 'alert' : 'status'}><Image size={26} aria-hidden="true" /><span>{t(!path ? missing : loading ? 'Loading photo…' : 'Photo could not be loaded')}</span>{path && photo.status === 'error' && <button type="button" className="button secondary" aria-label={t('Retry {label} photo', { label: t(label) })} onClick={() => { setPhoto({ status: 'loading', url: null }); setAttempt((value) => value + 1) }}><RotateCcw size={16} />{t('Retry')}</button>}</div>}
  </div>
}

export function ShiftDialog({ shift, person, onClose }) {
  const { t, date, time: formatTime, personName, designation } = useLanguage()
  const locationStatusLabel = (status) => status === 'outside_gate'
    ? 'Outside 500 m gate area · flag for review'
    : status === 'inside_gate'
      ? 'Location inside 500 m gate area · accuracy {meters} m'
      : 'Location unavailable · flag for review'
  return <Dialog title={t('Shift details')} onClose={onClose} wide>
    <p className="dialog-copy"><strong>{personName(person)}</strong> · #{person.employee_number} · {designation(person)}</p>
    <div className="photo-grid">{[['Check-in', shift.started_at, shift.start_photo_taken_at], ['Check-out', shift.ended_at, shift.end_photo_taken_at]].map(([label, time, captured], index) => {
      const path = index === 0 ? shift.start_photo : shift.end_photo
      const location = index === 0 ? shift.start_location : shift.end_location
      return <section key={label}>
        <h3>{t(label)}</h3><p>{time ? t('{date} at {time} IST', { date: date(time), time: formatTime(time) }) : t('Shift is still open')}</p>
        <RecordPhoto key={`${shift.id}-${path}`} path={path} label={label} missing={index === 1 && !shift.ended_at ? 'Check-out photo will appear when the shift ends.' : 'No photo was recorded for this action.'} />
        {captured && <p className="capture-timestamp">{t('Photo taken at {time} IST on {date}', { time: formatTime(captured, true), date: date(captured) })}</p>}
        {captured && <p className={`capture-location${index === 0 && shift.start_location_status === 'outside_gate' || index === 1 && shift.end_location_status === 'outside_gate' ? ' capture-location-danger' : ''}`}>{location ? t(locationStatusLabel(index === 0 ? shift.start_location_status : shift.end_location_status), { meters: Math.round(location.accuracy) }) : t('Location unavailable · flag for review')}</p>}
      </section>
    })}</div>
  </Dialog>
}

export function EmployeeDialog({ onClose, onSaved }) {
  const { t, errorText, personName } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [designation, setDesignation] = useState('')
  const [touched, setTouched] = useState({})
  const fullName = name.trim()
  const job = designation.trim()
  const validName = /[A-Za-z]/.test(fullName) && !/[^A-Za-z .'’-]/.test(fullName)
  const validJob = /[A-Za-z]/.test(job) && !/[^A-Za-z0-9 ./,'’()&+-]/.test(job)
  const nameError = touched.name && !validName
  const jobError = touched.job && !validJob
  async function submit(event) {
    event.preventDefault()
    setTouched({ name: true, job: true })
    if (!validName || !validJob) { event.currentTarget.elements.namedItem(!validName ? 'full_name' : 'department').focus(); return }
    setError('')
    setBusy(true)
    try {
      const employee = await addEmployee({ full_name: fullName, department: job })
      onSaved(t('{name} was added with employee ID {number}.', { name: personName(employee), number: employee.employee_number }), employee)
    } catch (failure) { setError(failure.message); setBusy(false) }
  }
  return <Dialog title={t('Add employee')} onClose={onClose} locked={busy}>
    <p className="dialog-copy">{t('An employee ID is assigned automatically. Next, a login and initial password will be generated. Share them privately with the employee.')}</p>
    <form className="form" onSubmit={submit} noValidate>
      <label>{t('Full name (in English)')}<input name="full_name" lang="en" autoComplete="off" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} onBlur={() => setTouched((current) => ({ ...current, name: true }))} aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'employee-name-error' : undefined} required /></label>
      {nameError && <p className="field-error" id="employee-name-error">{t('Enter the full name using English letters, spaces, apostrophes, dots or hyphens.')}</p>}
      <label>{t('Designation / Post (in English)')}<input name="department" lang="en" maxLength={80} autoComplete="off" value={designation} onChange={(event) => setDesignation(event.target.value)} onBlur={() => setTouched((current) => ({ ...current, job: true }))} aria-invalid={Boolean(jobError)} aria-describedby={jobError ? 'employee-job-error' : undefined} required /></label>
      {jobError && <p className="field-error" id="employee-job-error">{t('Enter a designation in English, such as Staff Nurse.')}</p>}
      {(validName || validJob) && <p className="dialog-copy"><strong>{t('Hindi preview')}</strong> <span lang="hi">{[validName && hindiName(fullName), validJob && hindiDesignation(job)].filter(Boolean).join(' · ')}</span></p>}
      {error && <p className="form-error" role="alert">{errorText(error)}</p>}
      <div className="dialog-actions"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t('Cancel')}</button><button className="button primary" disabled={busy}>{t(busy ? 'Adding…' : 'Add employee')}</button></div>
    </form>
  </Dialog>
}

export function EmployeeLoginDialog({ person, autoStart = false, reset = false, onClose, onSaved }) {
  const { t, personName, errorText } = useLanguage()
  const [password] = useState(() => makeStaffPassword(person.full_name))
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const started = useRef(false)
  const label = { name: personName(person), number: person.employee_number }
  async function createLogin() {
    setBusy(true)
    setError('')
    try { await activateEmployee(person, password, reset); setReady(true) }
    catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  useEffect(() => {
    if (autoStart && !started.current) {
      started.current = true
      createLogin()
    }
  }, [autoStart])
  function close() {
    if (ready) onSaved(t(reset ? '{name}’s password was reset.' : '{name} can now sign in with employee ID {number}.', label))
    else onClose()
  }
  const title = t(reset ? 'Reset password' : 'Set up login')
  return <Dialog title={title} onClose={close} locked={busy || ready}>
    <p className="dialog-copy"><strong>{label.name}</strong> · #{label.number}</p>
    {reset && !ready && <p className="dialog-copy">{t('Generate a temporary password after confirming the employee’s identity.')}</p>}
    {reset && !ready && <p className="dialog-copy">{t('Their current password will stop working. Share the temporary password privately and ask them to change it from Your account.')}</p>}
    {ready && <div className="form">
      <label><span>{t('Employee ID')}</span><input aria-label={t('Employee ID')} value={label.number} readOnly /></label>
      <label><span>{t(reset ? 'Temporary password' : 'Initial password')}</span><input aria-label={t(reset ? 'Temporary password' : 'Initial password')} value={password} readOnly autoComplete="off" onFocus={(event) => event.target.select()} /><small>{t('Share this password privately before closing.')}</small></label>
    </div>}
    {error && <p className="form-error" role="alert">{errorText(error)}</p>}
    <div className="dialog-actions">{ready ? <button className="button primary" onClick={close}>{t('Done')}</button> : <><button className="button secondary" disabled={busy} onClick={close}>{t('Cancel')}</button><button className="button primary" disabled={busy} onClick={createLogin}>{busy ? t('Saving…') : title}</button></>}</div>
  </Dialog>
}

export function PasswordHelpDialog({ onClose }) {
  const { t } = useLanguage()
  return <Dialog title={t('Forgot password?')} onClose={onClose}>
    <p className="dialog-copy">{t('Contact your attendance administrator with your employee ID to request a temporary password.')}</p>
    <p className="dialog-copy">{t('After signing in, open Your account to set a password of your choice.')}</p>
    <div className="dialog-actions"><button className="button primary" onClick={onClose}>{t('Done')}</button></div>
  </Dialog>
}

export function EmployeeStatusDialog({ person, onClose, onSaved }) {
  const { t, personName, errorText } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const action = person.active ? 'Deactivate' : 'Reactivate'
  async function submit() {
    setBusy(true)
    try {
      await setEmployeeActive(person, !person.active)
      onSaved(t(person.active ? '{name} was deactivated.' : '{name} was reactivated.', { name: personName(person) }))
    } catch (failure) { setError(failure.message); setBusy(false) }
  }
  return <Dialog title={t(person.active ? 'Deactivate employee' : 'Reactivate employee')} onClose={onClose} locked={busy}>
    <p className="dialog-copy"><strong>{personName(person)}</strong> · #{person.employee_number}</p>
    <p className="dialog-copy">{t(person.active ? '{name} will lose access to the attendance portal. Their shift history will be preserved.' : '{name} will regain access to the attendance portal.', { name: personName(person) })}</p>
    {error && <p className="form-error" role="alert">{errorText(error)}</p>}
    <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={onClose}>{t('Cancel')}</button><button className={`button ${person.active ? 'danger' : 'primary'}`} disabled={busy} onClick={submit}>{t(busy ? 'Saving…' : action)}</button></div>
  </Dialog>
}

export function AccountDialog({ profile, onClose, onSaved }) {
  const { t, personName, designation, errorText } = useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    const { current, password, confirm } = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    if (password !== confirm) { setError('The new passwords do not match.'); return }
    if (current === password) { setError('Choose a password different from your current one.'); return }
    setBusy(true)
    const { error: failure } = await supabase.auth.updateUser({ password, current_password: current })
    if (failure) { setError(failure.code === 'invalid_credentials' ? 'Your current password could not be verified.' : failure.message); setBusy(false); return }
    if (supabase) {
      const { error: clearError } = await supabase.rpc('clear_temporary_password')
      if (clearError) { setError(clearError.message); setBusy(false); return }
    }
    onSaved(t('Your password was changed.'), null, true)
  }
  return <Dialog title={t('Your account')} onClose={onClose} locked={busy}>
    <p className="dialog-copy"><strong>{personName(profile)}</strong> · #{profile.employee_number} · {designation(profile)}</p>
    {supabase ? <form className="form" onSubmit={submit}>
      <label>{t('Current password')}<input name="current" type="password" autoComplete="current-password" required /></label>
      <label>{t('New password')}<input name="password" type="password" minLength={6} maxLength={72} autoComplete="new-password" required /></label>
      <label>{t('Confirm password')}<input name="confirm" type="password" minLength={6} maxLength={72} autoComplete="new-password" required /></label>
      {error && <p className="form-error" role="alert">{errorText(error)}</p>}
      <div className="dialog-actions"><button className="button primary" disabled={busy}><LockKeyhole size={16} /> {t(busy ? 'Saving…' : 'Change password')}</button></div>
    </form> : <p className="dialog-copy">{t('You are using a sample staff account.')}</p>}
  </Dialog>
}

export function HelpDialog({ onClose }) {
  const { t } = useLanguage()
  return <Dialog title={t('Attendance help')} onClose={onClose}>
    <div className="help-body"><CircleHelp size={25} /><div><p>{t('At the hospital gate, select Start shift when you arrive or End shift when you leave. Allow camera access, take a photo, and confirm.')}</p><p>{t('Allow camera and location access in your browser site settings. If access is blocked, update the permissions and try again. A missing location is flagged for review; you can still confirm your photo.')}</p><p>{t('Use Attendance logs to see your recorded shifts and hours. Report missing or incorrect entries to your attendance administrator.')}</p><p>{t('The portal uses India Standard Time. On a phone, open the site over HTTPS to use the camera.')}</p></div></div>
    <div className="dialog-actions"><button className="button primary" onClick={onClose}>{t('Done')}</button></div>
  </Dialog>
}
