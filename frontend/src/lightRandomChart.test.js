import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLocalTimestamp, formatClockTick, buildLightRandomChart } from './lightRandomChart.js'

test('parseLocalTimestamp parses local time and rejects bad input', () => {
  assert.equal(parseLocalTimestamp('2026-12-01 09:05:07'), new Date(2026, 11, 1, 9, 5, 7).getTime())
  assert.equal(parseLocalTimestamp(''), null)
  assert.equal(parseLocalTimestamp('not-a-date'), null)
})

test('formatClockTick formats epoch ms to HH:MM:SS', () => {
  assert.equal(formatClockTick(new Date(2026, 11, 1, 9, 5, 7).getTime()), '09:05:07')
})

test('random points sorted by time, no nulls', () => {
  const r = buildLightRandomChart(
    { recordedAt: [], light: [] },
    { recordedAt: ['2026-12-01 09:00:10', '2026-12-01 09:00:05'], values: [40, 30] })
  assert.deepEqual(r.randomData.map((p) => p.y), [30, 40])
  assert.ok(r.randomData.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))
})

test('empty light leaves only random, xMin/xMax from random', () => {
  const r = buildLightRandomChart(
    { recordedAt: [], light: [] },
    { recordedAt: ['2026-12-01 09:00:10', '2026-12-01 09:00:05'], values: [40, 30] })
  assert.equal(r.lightData.length, 0)
  assert.equal(r.xMin, new Date(2026, 11, 1, 9, 0, 5).getTime())
  assert.equal(r.xMax, new Date(2026, 11, 1, 9, 0, 10).getTime())
})

test('empty random lets axis autoscale and keeps all light', () => {
  const e = buildLightRandomChart(
    { recordedAt: ['2026-12-01 09:00:05'], light: [500] },
    { recordedAt: [], values: [] })
  assert.equal(e.xMin, null)
  assert.equal(e.xMax, null)
  assert.equal(e.lightData.length, 1)
})

test('light outside random range is hidden (decision i)', () => {
  const s = buildLightRandomChart(
    { recordedAt: ['2026-11-01 08:00:00', '2026-12-01 09:00:07'], light: [100, 500] },
    { recordedAt: ['2026-12-01 09:00:05', '2026-12-01 09:00:10'], values: [30, 40] })
  assert.equal(s.lightData.length, 1)
  assert.equal(s.lightData[0].y, 500)
})

test('two points in the same second are both kept', () => {
  const d = buildLightRandomChart(
    { recordedAt: [], light: [] },
    { recordedAt: ['2026-12-01 09:00:05', '2026-12-01 09:00:05'], values: [30, 70] })
  assert.equal(d.randomData.length, 2)
})

test('invalid timestamp or non-finite value is skipped', () => {
  const bad = buildLightRandomChart(
    { recordedAt: [], light: [] },
    { recordedAt: ['bad', '2026-12-01 09:00:05'], values: [50, null] })
  assert.equal(bad.randomData.length, 0)
})
