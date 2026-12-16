import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export interface AdminWindowStats {
  newUsers: number
  successfulGenerations: number
}

export interface AdminStatsSummary {
  today: AdminWindowStats
  last7Days: AdminWindowStats
  timeZone: string
  utcOffset: string
  todayDate: string
  last7DaysStartDate: string
  last7DaysEndDate: string
  generatedAt: string
}

export interface AdminStatsWindow {
  now: Date
  todayStart: Date
  last7DaysStart: Date
  tomorrowStart: Date
  timeZone: string
  utcOffset: string
  todayDate: string
  last7DaysStartDate: string
  last7DaysEndDate: string
  generatedAt: string
}

function formatLocalCalendarDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatUtcOffset(date: Date): string {
  // JS getTimezoneOffset() is (UTC - local) in minutes; negate for standard UTC±HH:MM display.
  const offsetMinutes = -date.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const absMinutes = Math.abs(offsetMinutes)
  const hours = String(Math.floor(absMinutes / 60)).padStart(2, '0')
  const minutes = String(absMinutes % 60).padStart(2, '0')
  return `UTC${sign}${hours}:${minutes}`
}

function resolveRuntimeTimeZone(fallbackUtcOffset: string): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (typeof resolved === 'string' && resolved.trim().length > 0) {
      return resolved.trim()
    }
  } catch {
    // Fall back to actual UTC offset without fabricating a named zone.
  }
  return fallbackUtcOffset
}

export function buildAdminStatsWindow(now: Date = new Date()): AdminStatsWindow {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error('Invalid reference timestamp')
  }

  const referenceNow = new Date(now.getTime())

  // Align strictly with POST /api/generate's server-local midnight bucket (setHours(0, 0, 0, 0)).
  const todayStart = new Date(referenceNow.getTime())
  todayStart.setHours(0, 0, 0, 0)

  const tomorrowStart = new Date(todayStart.getTime())
  tomorrowStart.setDate(tomorrowStart.getDate() + 1)
  tomorrowStart.setHours(0, 0, 0, 0)

  const last7DaysStart = new Date(todayStart.getTime())
  last7DaysStart.setDate(last7DaysStart.getDate() - 6)
  last7DaysStart.setHours(0, 0, 0, 0)

  const utcOffset = formatUtcOffset(referenceNow)
  const timeZone = resolveRuntimeTimeZone(utcOffset)
  const todayDate = formatLocalCalendarDate(todayStart)
  const last7DaysStartDate = formatLocalCalendarDate(last7DaysStart)

  return {
    now: referenceNow,
    todayStart,
    last7DaysStart,
    tomorrowStart,
    timeZone,
    utcOffset,
    todayDate,
    last7DaysStartDate,
    last7DaysEndDate: todayDate,
    generatedAt: referenceNow.toISOString(),
  }
}

function assertNonNegativeSafeInteger(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid metric result for ${label}`)
  }
  return value
}

function normalizeAggregateSum(
  aggregateResult: { _sum?: { count?: number | null } | null } | null | undefined,
  label: string
): number {
  if (!aggregateResult || typeof aggregateResult !== 'object' || !aggregateResult._sum) {
    throw new Error(`Invalid aggregate response for ${label}`)
  }
  const sum = aggregateResult._sum.count
  if (sum === null) {
    return 0
  }
  return assertNonNegativeSafeInteger(sum, label)
}

export async function getAdminStats(now: Date = new Date()): Promise<AdminStatsSummary> {
  const window = buildAdminStatsWindow(now)
  const todayRange = { gte: window.todayStart, lt: window.tomorrowStart }
  const last7DaysRange = { gte: window.last7DaysStart, lt: window.tomorrowStart }

  const [todayUsersRaw, last7DaysUsersRaw, todayUsageRaw, last7DaysUsageRaw] =
    await prisma.$transaction(
      async (tx) => {
        return Promise.all([
          tx.user.count({
            where: { createdAt: todayRange },
          }),
          tx.user.count({
            where: { createdAt: last7DaysRange },
          }),
          tx.dailyUsage.aggregate({
            where: { date: todayRange },
            _sum: { count: true },
          }),
          tx.dailyUsage.aggregate({
            where: { date: last7DaysRange },
            _sum: { count: true },
          }),
        ])
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      }
    )

  const todayNewUsers = assertNonNegativeSafeInteger(todayUsersRaw, 'today.newUsers')
  const last7DaysNewUsers = assertNonNegativeSafeInteger(last7DaysUsersRaw, 'last7Days.newUsers')
  const todaySuccessfulGenerations = normalizeAggregateSum(
    todayUsageRaw,
    'today.successfulGenerations'
  )
  const last7DaysSuccessfulGenerations = normalizeAggregateSum(
    last7DaysUsageRaw,
    'last7Days.successfulGenerations'
  )

  return {
    today: {
      newUsers: todayNewUsers,
      successfulGenerations: todaySuccessfulGenerations,
    },
    last7Days: {
      newUsers: last7DaysNewUsers,
      successfulGenerations: last7DaysSuccessfulGenerations,
    },
    timeZone: window.timeZone,
    utcOffset: window.utcOffset,
    todayDate: window.todayDate,
    last7DaysStartDate: window.last7DaysStartDate,
    last7DaysEndDate: window.last7DaysEndDate,
    generatedAt: window.generatedAt,
  }
}
