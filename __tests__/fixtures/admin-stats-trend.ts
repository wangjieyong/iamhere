import type { AdminStatsTrend, TrendPoint } from '@/lib/admin-stats-trend'

export function observed(newUsers: number, successfulGenerations: number, generatingUsers: number): TrendPoint {
  return {
    status: 'observed',
    metrics: {
      newUsers,
      successfulGenerations,
      generatingUsers,
      generationsPerGeneratingUser: generatingUsers === 0 ? null : successfulGenerations / generatingUsers,
    },
  }
}

export const inconsistentTrendCases = [
  ['30-day count below the 7-day count', { last30Days: { summary: observed(5, 13, 3) } }],
  ['30-day count above the number of possible accounts', { last30Days: { summary: observed(5, 13, 6) } }],
  ['same-date offset that contradicts the named zone', { utcOffset: '+01:00' }],
] as const satisfies ReadonlyArray<readonly [string, Partial<AdminStatsTrend>]>

export function sampleTrend(empty = false): AdminStatsTrend {
  const dates = Array.from({ length: 30 }, (_, index) => new Date(Date.UTC(2026, 10, 17 + index)).toISOString().slice(0, 10))
  const activeDays = new Map([
    ['2026-11-17', observed(1, 1, 1)],
    ['2026-12-10', observed(2, 7, 3)],
    ['2026-12-16', observed(2, 5, 2)],
  ])
  return {
    status: 'ok',
    asOf: '2026-12-16T04:00:00.000Z',
    timeZone: 'Asia/Shanghai',
    utcOffset: '+08:00',
    coverage: 'unverified',
    currentRegisteredUsers: empty ? 0 : 6,
    days: dates.map((date, index) => ({
      date,
      isPartial: index === 29,
      ...(empty ? observed(0, 0, 0) : activeDays.get(date) ?? observed(0, 0, 0)),
    })),
    last7Days: { summary: empty ? observed(0, 0, 0) : observed(4, 12, 4) },
    last30Days: { summary: empty ? observed(0, 0, 0) : observed(5, 13, 5) },
  }
}

export function addGap(trend: AdminStatsTrend, date: string): AdminStatsTrend {
  const gap = { status: 'historical_gap', metrics: null } as const
  const days = trend.days.map(day => day.date === date ? { ...day, ...gap } : day)
  return {
    ...trend,
    days,
    last7Days: days.slice(-7).some(day => day.status === gap.status) ? { summary: gap } : trend.last7Days,
    last30Days: { summary: gap },
  }
}
