// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LanguageProvider, PreferenceControls } from './language'
import { EmployeeDialog, EmployeeLoginDialog, EmployeeStatusDialog, ShiftDialog } from './dialogs'
import * as data from './data'

// JSDOM has no native dialog implementation. Test our focus restoration separately
// from browser focus trapping, which still requires a real-browser check.
HTMLDialogElement.prototype.showModal ??= function () {}
HTMLDialogElement.prototype.close ??= function () {}

const person = { id: 'test-only', full_name: 'Sample Nurse', employee_number: 99, department: 'Staff Nurse', active: true }
const shift = { id: 'synthetic-shift', started_at: '2026-12-25T22:00:00+05:30', ended_at: null, start_photo: 'synthetic-photo', end_photo: null }
let root, container, trigger

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function () { this.open = true; this.querySelector('button')?.focus() })
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function () { this.open = false })
  sessionStorage.clear()
  document.cookie = 'pilana-language=en; Path=/'
  document.cookie = 'pilana-theme=light; Path=/'
  trigger = document.createElement('button')
  trigger.textContent = 'Open details'
  document.body.append(trigger)
  trigger.focus()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  document.body.replaceChildren()
  document.body.style.overflow = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function render(element) {
  await act(async () => root.render(<LanguageProvider>{element}</LanguageProvider>))
}
async function click(element) {
  await act(async () => element.click())
}
function buttons(text) { return Array.from(container.querySelectorAll('button')).filter((button) => button.textContent.includes(text)) }

test('photo feedback stays until image load; missing checkout is independent; close restores trigger focus', async () => {
  let resolve
  vi.spyOn(data, 'readPhoto').mockReturnValue(new Promise((done) => { resolve = done }))
  await render(<ShiftDialog shift={shift} person={person} onClose={() => root.render(null)} />)
  expect(container.textContent).toContain('Loading photo…')
  expect(container.textContent).toContain('Check-out photo will appear when the shift ends.')
  expect(data.readPhoto).toHaveBeenCalledTimes(1)
  expect(document.body.style.overflow).toBe('hidden')
  await act(async () => resolve('data:image/jpeg;base64,synthetic'))
  const frame = container.querySelector('.record-photo')
  const img = frame.querySelector('img')
  expect(frame.getAttribute('aria-busy')).toBe('true')
  expect(img.className).toBe('photo-loading')
  expect(frame.textContent).toContain('Loading photo…')
  await act(async () => img.dispatchEvent(new Event('load')))
  expect(frame.getAttribute('aria-busy')).toBe('false')
  expect(frame.querySelector('.photo-feedback')).toBeNull()
  expect(frame.querySelector('img')).toBe(img)
  await click(container.querySelector('[aria-label="Close dialog"]'))
  expect(document.activeElement).toBe(trigger)
  expect(document.body.style.overflow).toBe('')
})

test('photo request and image failures both offer a fresh retry', async () => {
  vi.spyOn(data, 'readPhoto').mockRejectedValueOnce(new Error('synthetic network failure')).mockResolvedValue('data:image/jpeg;base64,synthetic')
  await render(<ShiftDialog shift={shift} person={person} onClose={() => {}} />)
  expect(container.textContent).toContain('Photo could not be loaded')
  await click(container.querySelector('[aria-label="Retry Check-in photo"]'))
  expect(data.readPhoto).toHaveBeenLastCalledWith('synthetic-photo', { retry: true })
  expect(container.querySelector('.record-photo').textContent).toContain('Loading photo…')
  await act(async () => container.querySelector('img').dispatchEvent(new Event('error')))
  expect(container.textContent).toContain('Photo could not be loaded')
  await click(container.querySelector('[aria-label="Retry Check-in photo"]'))
  await act(async () => container.querySelector('img').dispatchEvent(new Event('load')))
  expect(container.querySelector('.record-photo').getAttribute('aria-busy')).toBe('false')
})

test('completed shifts with no recorded photos have no network request or retry action', async () => {
  vi.spyOn(data, 'readPhoto')
  await render(<ShiftDialog shift={{ ...shift, start_photo: null, ended_at: '2026-12-26T02:00:00+05:30' }} person={person} onClose={() => {}} />)
  expect(container.querySelectorAll('.photo-feedback')).toHaveLength(2)
  expect(container.textContent).toContain('No photo was recorded for this action.')
  expect(container.textContent).not.toContain('Shift is still open')
  expect(data.readPhoto).not.toHaveBeenCalled()
  expect(buttons('Retry')).toHaveLength(0)
})

test('invalid employee fields are described and focused before any employee is created', async () => {
  vi.spyOn(data, 'addEmployee')
  await render(<EmployeeDialog onClose={() => {}} onSaved={() => {}} />)
  expect(container.textContent).toContain('Next, a login and initial password will be generated.')
  await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  const name = container.querySelector('[name="full_name"]')
  expect(name.getAttribute('aria-invalid')).toBe('true')
  expect(document.activeElement).toBe(name)
  expect(document.getElementById(name.getAttribute('aria-describedby')).textContent).toContain('English letters')
  expect(container.querySelector('[name="department"]').getAttribute('aria-invalid')).toBe('true')
  expect(data.addEmployee).not.toHaveBeenCalled()
})

test('employee access actions explain consequences and do not commit when opened or cancelled', async () => {
  vi.spyOn(data, 'setEmployeeActive')
  vi.spyOn(data, 'activateEmployee')
  const close = vi.fn()
  await render(<EmployeeStatusDialog person={person} onClose={close} onSaved={() => {}} />)
  expect(container.textContent).toContain('#99')
  expect(container.textContent).toContain('will lose access')
  expect(container.textContent).toContain('shift history will be preserved')
  await click(buttons('Cancel')[0])
  expect(close).toHaveBeenCalledOnce()
  expect(data.setEmployeeActive).not.toHaveBeenCalled()
  await render(<EmployeeLoginDialog person={person} reset onClose={close} onSaved={() => {}} />)
  expect(container.textContent).toContain('Their current password will stop working.')
  expect(data.activateEmployee).not.toHaveBeenCalled()
})

test('new photo guidance is translated into Hindi', async () => {
  vi.spyOn(data, 'readPhoto').mockRejectedValue(new Error('synthetic failure'))
  await render(<><PreferenceControls /><ShiftDialog shift={shift} person={person} onClose={() => {}} /></>)
  await click(buttons('हिन्दी')[0])
  expect(document.documentElement.lang).toBe('hi')
  expect(container.textContent).toContain('शिफ्ट समाप्त होने पर प्रस्थान की फ़ोटो दिखाई देगी।')
  expect(container.textContent).not.toContain('Photo could not be loaded')
  expect(container.querySelector('[aria-label="आगमन की फ़ोटो फिर लोड करें"]')).not.toBeNull()
})
