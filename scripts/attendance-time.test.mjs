import test from 'node:test'
import assert from 'node:assert/strict'
import { dailyShiftMilliseconds, dailyWorkedMilliseconds } from '../src/attendance-time.mjs'

const shift = (start, end = null) => ({ started_at: start, ended_at: end })
const at = (value) => Date.parse(`${value}+05:30`)
const hour = 3_600_000

test('daily totals clip same-day and overnight shifts to IST, including open shifts', () => {
  const day = '2026-12-26'
  const now = at('2026-12-26T10:00:00')
  assert.equal(dailyShiftMilliseconds(shift('2026-12-26T02:30:00Z', '2026-12-26T03:30:00Z'), day, now), hour)
  assert.equal(dailyShiftMilliseconds(shift('2026-12-25T22:00:00+05:30', '2026-12-26T02:00:00+05:30'), day, now), 2 * hour)
  assert.equal(dailyShiftMilliseconds(shift('2026-12-25T22:00:00+05:30'), day, now), 10 * hour)
  assert.equal(dailyWorkedMilliseconds([
    shift('2026-12-25T22:00:00+05:30', '2026-12-26T02:00:00+05:30'),
    shift('2026-12-26T08:00:00+05:30'),
  ], day, now), 4 * hour)
})

test('midnight boundaries do not count time from the adjacent day', () => {
  const day = '2026-12-26'
  const later = at('2026-12-28T10:00:00')
  assert.equal(dailyShiftMilliseconds(shift('2026-12-25T22:00:00+05:30', '2026-12-26T00:00:00+05:30'), day, later), 0)
  assert.equal(dailyShiftMilliseconds(shift('2026-12-27T00:00:00+05:30'), day, later), 0)
  assert.equal(dailyShiftMilliseconds(shift('2026-12-26T23:00:00+05:30', '2026-12-27T02:00:00+05:30'), day, later), hour)
  assert.equal(dailyShiftMilliseconds(shift('2026-12-25T22:00:00+05:30'), day, at('2026-12-26T00:00:00')), 0)
  assert.equal(dailyShiftMilliseconds(shift('2026-12-26T00:00:00+05:30'), day, at('2026-12-26T00:01:00')), 60_000)
  assert.equal(dailyShiftMilliseconds(shift('2026-12-25T22:00:00+05:30'), day, later), 24 * hour)
})
