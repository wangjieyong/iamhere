import { isAdminStatsTrend, localSnapshotTime } from '@/lib/admin-stats-trend'
import { addGap, inconsistentTrendCases, observed, sampleTrend } from '../fixtures/admin-stats-trend'

it('accepts one continuous local date sequence with coherent deduplicated window totals', () => {
  const trend = sampleTrend()
  expect(isAdminStatsTrend(trend)).toBe(true)
  expect(isAdminStatsTrend(sampleTrend(true))).toBe(true)
  expect(isAdminStatsTrend(addGap(trend, '2026-12-01'))).toBe(true)
  expect(isAdminStatsTrend(addGap(trend, '2026-12-16'))).toBe(true)
  expect(isAdminStatsTrend({ ...trend, timeZone: 'UTC+08:00' })).toBe(true)
  expect(localSnapshotTime('2026-12-15T16:00:00.000Z', '+08:00')).toBe('2026-12-16T00:00:00.000Z')
  expect(localSnapshotTime('2026-12-16T03:30:00.000Z', '-03:30')).toBe('2026-12-16T00:00:00.000Z')
})

it('rejects missing days, invalid buckets, inconsistent ranges and nonnumeric metrics', () => {
  const trend = sampleTrend()
  for (const invalid of [
    { ...trend, days: trend.days.slice(1) },
    { ...trend, days: [...trend.days].reverse() },
    { ...trend, asOf: '2026-12-15T15:59:59.999Z' },
    { ...trend, asOf: '2026-11-31T12:00:00.000Z' },
    { ...trend, utcOffset: '+99:00' },
    { ...trend, timeZone: 'Unknown/Zone' },
    { ...trend, days: trend.days.map(day => ({ ...day, isPartial: false })) },
    { ...trend, currentRegisteredUsers: '6' },
    { ...trend, last7Days: { summary: observed(4, 11, 4) } },
    { ...trend, last7Days: { summary: observed(4, 12, 1) } },
    { ...trend, last7Days: { summary: observed(4, 12, 6) } },
    { ...trend, last7Days: { summary: observed(4, 12, 0) } },
    { ...trend, days: addGap(trend, '2026-12-01').days },
    { ...trend, last30Days: addGap(trend, '2026-12-01').last30Days },
  ]) {
    expect(isAdminStatsTrend(invalid)).toBe(false)
  }
})

it.each(inconsistentTrendCases)('rejects %s', (_, patch) => {
  expect(isAdminStatsTrend({ ...sampleTrend(), ...patch })).toBe(false)
})

it.each([4, 5])('accepts %i long-window accounts when the earlier day adds at most one', generatingUsers => {
  const trend = sampleTrend()
  expect(isAdminStatsTrend({ ...trend, last30Days: { summary: observed(5, 13, generatingUsers) } })).toBe(true)
})

it.each([
  ['2026-03-08T06:59:59.999Z', '-05:00', '-04:00'],
  ['2026-03-08T07:00:00.000Z', '-04:00', '-05:00'],
  ['2026-11-01T05:59:59.999Z', '-04:00', '-05:00'],
  ['2026-11-01T06:00:00.000Z', '-05:00', '-04:00'],
])('uses the named zone offset at the snapshot instant %s', (asOf, utcOffset, wrongOffset) => {
  const date = new Date(asOf.slice(0, 10) + 'T00:00:00.000Z')
  date.setUTCDate(date.getUTCDate() - 29)
  const days = sampleTrend(true).days.map(day => {
    const point = { ...day, date: date.toISOString().slice(0, 10) }
    date.setUTCDate(date.getUTCDate() + 1)
    return point
  })
  const trend = { ...sampleTrend(true), days, asOf, timeZone: 'America/New_York' }
  expect(isAdminStatsTrend({ ...trend, utcOffset })).toBe(true)
  expect(isAdminStatsTrend({ ...trend, utcOffset: wrongOffset })).toBe(false)
})

it.each([
  ['UTC', '+00:00'],
  ['Asia/Kathmandu', '+05:45'],
  ['UTC-03:30', '-03:30'],
])('accepts %s with its offset %s', (timeZone, utcOffset) => {
  expect(isAdminStatsTrend({ ...sampleTrend(), timeZone, utcOffset })).toBe(true)
})
