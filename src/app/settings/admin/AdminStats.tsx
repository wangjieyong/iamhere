'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { AlertCircle, BarChart3, Camera, Info, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTranslation } from '@/hooks/use-translation'
import type { AdminStatsSummary } from '@/lib/admin-stats'
import { isAdminStatsTrend, localSnapshotTime, type AdminStatsTrend as Trend } from '@/lib/admin-stats-trend'
import { AdminStatsTrend, type WindowLength } from './AdminStatsTrend'

type LoadState = 'loading' | 'ready' | 'error' | 'denied'

interface ScopedAdminStatsState {
  ownerUserId: string
  loadState: LoadState
  stats: Trend | null
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isValidAdminStatsSummary(payload: unknown): payload is AdminStatsSummary {
  if (!payload || typeof payload !== 'object') return false
  const data = payload as Record<string, unknown>

  if (!data.today || typeof data.today !== 'object') return false
  if (!data.last7Days || typeof data.last7Days !== 'object') return false

  const today = data.today as Record<string, unknown>
  const last7Days = data.last7Days as Record<string, unknown>

  return (
    isNonNegativeSafeInteger(today.newUsers) &&
    isNonNegativeSafeInteger(today.successfulGenerations) &&
    isNonNegativeSafeInteger(last7Days.newUsers) &&
    isNonNegativeSafeInteger(last7Days.successfulGenerations) &&
    isNonEmptyString(data.timeZone) &&
    isNonEmptyString(data.utcOffset) &&
    isNonEmptyString(data.todayDate) &&
    isNonEmptyString(data.last7DaysStartDate) &&
    isNonEmptyString(data.last7DaysEndDate) &&
    isNonEmptyString(data.generatedAt)
  )
}

function AdminStatsSessionBody({ sessionUserId }: { sessionUserId: string }) {
  const router = useRouter()
  const { t } = useTranslation()

  const [windowLength, setWindowLength] = useState<WindowLength>(7)
  const [scopedState, setScopedState] = useState<ScopedAdminStatsState>(() => ({
    ownerUserId: sessionUserId,
    loadState: 'loading',
    stats: null,
  }))

  const abortControllerRef = useRef<AbortController | null>(null)
  const requestIdRef = useRef(0)
  const activeUserIdRef = useRef(sessionUserId)
  activeUserIdRef.current = sessionUserId

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }
  }, [])

  const loadStats = useCallback(
    async (expectedUserId: string) => {
      abortInFlight()
      const controller = new AbortController()
      abortControllerRef.current = controller
      const requestId = ++requestIdRef.current

      // Clear stale metrics before retrying so failed requests never retain or fall back to old/zero values.
      setScopedState({
        ownerUserId: expectedUserId,
        loadState: 'loading',
        stats: null,
      })

      try {
        const response = await fetch('/api/admin/stats?view=trend', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        })

        if (
          controller.signal.aborted ||
          requestId !== requestIdRef.current ||
          activeUserIdRef.current !== expectedUserId
        ) {
          return
        }

        if (response.status === 401) {
          setScopedState({
            ownerUserId: expectedUserId,
            loadState: 'denied',
            stats: null,
          })
          router.replace('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
          return
        }

        if (response.status === 403) {
          setScopedState({
            ownerUserId: expectedUserId,
            loadState: 'denied',
            stats: null,
          })
          router.replace('/settings')
          return
        }

        if (response.status !== 200) {
          setScopedState({
            ownerUserId: expectedUserId,
            loadState: 'error',
            stats: null,
          })
          return
        }

        const payload: unknown = await response.json()
        if (
          controller.signal.aborted ||
          requestId !== requestIdRef.current ||
          activeUserIdRef.current !== expectedUserId
        ) {
          return
        }

        if (!isAdminStatsTrend(payload)) {
          setScopedState({
            ownerUserId: expectedUserId,
            loadState: 'error',
            stats: null,
          })
          return
        }

        setScopedState({
          ownerUserId: expectedUserId,
          loadState: 'ready',
          stats: payload,
        })
      } catch {
        if (
          controller.signal.aborted ||
          requestId !== requestIdRef.current ||
          activeUserIdRef.current !== expectedUserId
        ) {
          return
        }
        setScopedState({
          ownerUserId: expectedUserId,
          loadState: 'error',
          stats: null,
        })
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null
        }
      }
    },
    [abortInFlight, router]
  )

  useEffect(() => {
    void loadStats(sessionUserId)

    return () => {
      requestIdRef.current += 1
      abortInFlight()
    }
  }, [sessionUserId, loadStats, abortInFlight])

  useEffect(() => {
    const handlePageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      requestIdRef.current += 1
      abortInFlight()
      // Remove metrics before the browser can retain this DOM for restoration.
      flushSync(() => setScopedState({ ownerUserId: sessionUserId, loadState: 'loading', stats: null }))
    }
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void loadStats(sessionUserId)
      }
    }
    window.addEventListener('pagehide', handlePageHide)
    window.addEventListener('pageshow', handlePageShow)
    return () => {
      window.removeEventListener('pagehide', handlePageHide)
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [sessionUserId, loadStats, abortInFlight])

  const isOwnedByCurrentUser = scopedState.ownerUserId === sessionUserId
  const loadState: LoadState = isOwnedByCurrentUser ? scopedState.loadState : 'loading'
  const stats = isOwnedByCurrentUser && loadState === 'ready' ? scopedState.stats : null

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold">{t('adminStats.tableTitle')}</h2>
            <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
              {t('adminStats.readOnlyBadge')}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">{t('adminStats.subtitle')}</p>
        </div>

        {loadState === 'ready' && stats && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadStats(sessionUserId)}
          >
            <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
            {t('adminStats.refresh')}
          </Button>
        )}
      </div>

      {loadState === 'loading' && (
        <Card>
          <CardContent className="py-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <div
              className="animate-spin rounded-full h-7 w-7 border-b-2 border-primary"
              aria-hidden="true"
            />
            <p className="text-sm">{t('adminStats.loading')}</p>
          </CardContent>
        </Card>
      )}

      {loadState === 'error' && (
        <Card className="border-destructive/30" role="alert">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2 text-lg text-destructive">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              <span>{t('adminStats.loadError')}</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="outline" onClick={() => void loadStats(sessionUserId)}>
              <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
              {t('adminStats.retry')}
            </Button>
          </CardContent>
        </Card>
      )}

      {loadState === 'ready' && stats && (
        <>
          <AdminStatsOverview stats={stats} />
          <AdminStatsTrend stats={stats} windowLength={windowLength} onWindowChange={setWindowLength} />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2 text-base">
                <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>{t('adminStats.methodologyTitle')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5">
                <li>{t('adminStats.methodologyUsers')}</li>
                <li>{t('adminStats.methodologyGenerations')}</li>
                <li>{t('adminStats.methodologyRetention')}</li>
              </ul>
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}

function AdminStatsOverview({ stats }: { stats: Trend }) {
  const { t } = useTranslation()
  const today = stats.days[29]
  const last7DaysRange = `${stats.days[23].date} ~ ${today.date}`
  const utcOffset = `UTC${stats.utcOffset}`
  const timeZone = stats.timeZone === utcOffset ? utcOffset : `${stats.timeZone} (${utcOffset})`
  const snapshot = localSnapshotTime(stats.asOf, stats.utcOffset).slice(0, 19).replace('T', ' ')
  const rows = [
    { key: 'today', label: t('adminStats.rowToday'), detail: `${today.date} · ${t('adminStats.todayPartial')}`, metrics: today.metrics },
    { key: 'last7days', label: t('adminStats.rowLast7Days'), detail: last7DaysRange, metrics: stats.last7Days.summary.metrics },
  ]
  return (
    <Card>
      <CardHeader className="space-y-2 p-4 sm:p-6">
        <dl>
          <dt className="text-sm font-medium">{t('adminStats.registeredStock')}</dt>
          <dd className="break-words text-2xl font-bold text-primary tabular-nums" data-testid="admin-stats-stock">
            {stats.currentRegisteredUsers}{' '}
            <span className="text-xs font-normal text-muted-foreground">{t('adminStats.unitAccounts')}</span>
          </dd>
        </dl>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <div>
            <dt className="font-medium text-foreground">{t('adminStats.asOf')}</dt>
            <dd><time dateTime={stats.asOf}>{snapshot}</time></dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">{t('adminStats.timeZoneLabel')}</dt>
            <dd data-testid="admin-stats-timezone">{timeZone}</dd>
          </div>
          <div>
            <dt className="font-medium text-foreground">{t('adminStats.dateRangeLabel')}</dt>
            <dd data-testid="admin-stats-date-range">{last7DaysRange}</dd>
          </div>
        </dl>
        <CardDescription>{t('adminStats.boundaryNote')}</CardDescription>
      </CardHeader>
      <CardContent className="px-4 sm:px-6">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b text-xs text-muted-foreground sm:text-sm">
              <th scope="col" className="w-2/5 py-2 pr-2 font-medium">{t('adminStats.colPeriod')}</th>
              <th scope="col" className="py-2 pr-2 font-medium">{t('adminStats.colNewUsers')}</th>
              <th scope="col" className="py-2 font-medium">{t('adminStats.colSuccessfulGenerations')}</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map(row => (
              <tr key={row.key}>
                <th scope="row" className="py-3 pr-2 align-top text-sm font-medium">
                  {row.label}
                  <div className="mt-0.5 text-xs font-normal text-muted-foreground">{row.detail}</div>
                </th>
                <td className="break-words py-3 pr-2 align-top font-semibold text-primary tabular-nums" data-testid={`metric-${row.key}-new-users`}>
                  {row.metrics?.newUsers ?? t('adminStats.historicalGap')}
                </td>
                <td className="break-words py-3 align-top font-semibold text-primary tabular-nums" data-testid={`metric-${row.key}-successful-generations`}>
                  {row.metrics?.successfulGenerations ?? t('adminStats.historicalGap')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}

export function AdminStats() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const { t } = useTranslation()

  const rawSessionUserId = (session?.user as { id?: unknown } | undefined)?.id
  const sessionUserId =
    status === 'authenticated' &&
    typeof rawSessionUserId === 'string' &&
    rawSessionUserId.trim().length > 0
      ? rawSessionUserId.trim()
      : null

  useEffect(() => {
    if (status === 'loading') {
      return
    }

    if (status === 'unauthenticated' || !sessionUserId) {
      router.replace('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
    }
  }, [status, sessionUserId, router])

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-white/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 min-h-16 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link
              href="/settings"
              prefetch={false}
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              ← {t('adminStats.backToSettings')}
            </Link>
            <div className="flex items-center space-x-2">
              <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
              <h1 className="text-lg font-semibold sm:text-xl">{t('adminStats.title')}</h1>
            </div>
          </div>
          <Link
            href="/"
            className="flex items-center space-x-2 font-semibold text-base hover:opacity-80 transition-opacity"
          >
            <Camera className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>SnapThere</span>
          </Link>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
        {status === 'authenticated' && sessionUserId ? (
          <AdminStatsSessionBody key={sessionUserId} sessionUserId={sessionUserId} />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold">{t('adminStats.tableTitle')}</h2>
                  <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
                    {t('adminStats.readOnlyBadge')}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">{t('adminStats.subtitle')}</p>
              </div>
            </div>

            {status === 'loading' && (
              <Card>
                <CardContent className="py-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
                  <div
                    className="animate-spin rounded-full h-7 w-7 border-b-2 border-primary"
                    aria-hidden="true"
                  />
                  <p className="text-sm">{t('adminStats.loading')}</p>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </main>
    </div>
  )
}
