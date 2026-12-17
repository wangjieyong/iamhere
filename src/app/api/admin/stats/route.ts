import { NextResponse } from 'next/server'
import { ADMIN_PRIVATE_CACHE_HEADERS, verifyAdminAccess } from '@/lib/admin-auth'
import { getAdminStats } from '@/lib/admin-stats'
import { isAdminStatsTrend, type AdminStatsTrend, type TrendPoint } from '@/lib/admin-stats-trend'
import { getRegistrationGenerationStats } from '@/lib/registration-generation-stats'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function projectPoint(point: TrendPoint): TrendPoint {
  if (point.status === 'historical_gap') return { status: point.status, metrics: null }
  const { newUsers, successfulGenerations, generatingUsers, generationsPerGeneratingUser } = point.metrics
  return {
    status: point.status,
    metrics: { newUsers, successfulGenerations, generatingUsers, generationsPerGeneratingUser },
  }
}

async function getTrend(): Promise<AdminStatsTrend> {
  const stats = await getRegistrationGenerationStats()
  if (stats.status !== 'ok') throw new Error('Statistics unavailable')

  const trend: AdminStatsTrend = {
    status: stats.status,
    asOf: stats.asOf,
    timeZone: stats.timeZone,
    utcOffset: stats.utcOffset,
    coverage: stats.coverage,
    currentRegisteredUsers: stats.currentRegisteredUsers,
    days: stats.last30Days.days.map(day => ({
      ...projectPoint(day),
      date: day.date,
      isPartial: day.isPartial,
    })),
    last7Days: { summary: projectPoint(stats.last7Days.summary) },
    last30Days: { summary: projectPoint(stats.last30Days.summary) },
  }
  if (!isAdminStatsTrend(trend)) throw new Error('Statistics unavailable')
  return trend
}

export function GET(): Promise<NextResponse>
export function GET(request: Request): Promise<NextResponse>
export async function GET(request?: Request) {
  try {
    const auth = await verifyAdminAccess()

    if (auth.status === 'unauthenticated') {
      return NextResponse.json(
        { error: 'UNAUTHENTICATED' },
        { status: 401, headers: ADMIN_PRIVATE_CACHE_HEADERS }
      )
    }

    if (auth.status === 'forbidden') {
      return NextResponse.json(
        { error: 'FORBIDDEN' },
        { status: 403, headers: ADMIN_PRIVATE_CACHE_HEADERS }
      )
    }

    if (auth.status !== 'authorized') {
      return NextResponse.json(
        { error: 'UNAVAILABLE' },
        { status: 503, headers: ADMIN_PRIVATE_CACHE_HEADERS }
      )
    }

    const views = request ? new URL(request.url).searchParams.getAll('view') : []
    const stats = views.length === 1 && views[0] === 'trend'
      ? await getTrend()
      : await getAdminStats()
    return NextResponse.json(stats, {
      status: 200,
      headers: ADMIN_PRIVATE_CACHE_HEADERS,
    })
  } catch {
    return NextResponse.json(
      { error: 'UNAVAILABLE' },
      { status: 503, headers: ADMIN_PRIVATE_CACHE_HEADERS }
    )
  }
}
