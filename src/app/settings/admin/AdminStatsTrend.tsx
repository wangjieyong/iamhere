'use client'

import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTranslation } from '@/hooks/use-translation'
import type { AdminStatsTrend as Trend } from '@/lib/admin-stats-trend'

const windows = [7, 30] as const
const metrics = [
  ['newUsers', 'adminStats.trendNewUsers', 'adminStats.unitAccounts'],
  ['successfulGenerations', 'adminStats.trendSuccesses', 'adminStats.unitGenerations'],
  ['generatingUsers', 'adminStats.trendGeneratingUsers', 'adminStats.unitAccounts'],
  ['generationsPerGeneratingUser', 'adminStats.trendAverage', 'adminStats.unitPerGeneratingUser'],
] as const

export type WindowLength = (typeof windows)[number]

export function AdminStatsTrend({ stats, windowLength, onWindowChange }: {
  stats: Trend
  windowLength: WindowLength
  onWindowChange: (length: WindowLength) => void
}) {
  const { locale, t } = useTranslation()
  const days = stats.days.slice(-windowLength)
  const { summary } = windowLength === 7 ? stats.last7Days : stats.last30Days
  const summaryMetrics = summary.metrics
  const label = (length: WindowLength) => t(length === 7 ? 'adminStats.rowLast7Days' : 'adminStats.rowLast30Days')
  const range = `${days[0].date} ~ ${days[days.length - 1].date}`
  const maxima = metrics.map(([key]) => Math.max(0, ...days.map(day => day.metrics?.[key] ?? 0)))
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const isEmpty = summaryMetrics?.newUsers === 0 && summaryMetrics.successfulGenerations === 0

  const average = (value: number, successes: number, accounts: number) => (
    <>
      {Number(value.toFixed(2)) !== value && '≈ '}{format.format(value)}
      <span className="block text-xs font-normal text-muted-foreground">
        {format.format(successes)} ÷ {format.format(accounts)}
      </span>
    </>
  )

  return (
    <Card>
      <CardHeader className="p-4 sm:p-6">
        <CardTitle className="text-lg">{t('adminStats.trendTitle')}</CardTitle>
        <CardDescription>{t('adminStats.coverageUnverified')}</CardDescription>
        <div role="group" aria-label={t('adminStats.dateRangeLabel')} className="flex flex-wrap gap-2 pt-3">
          {windows.map(length => (
            <Button
              key={length}
              type="button"
              size="sm"
              variant={length === windowLength ? 'default' : 'outline'}
              aria-pressed={length === windowLength}
              onClick={() => onWindowChange(length)}
            >
              {length === windowLength && <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />}
              {label(length)}
            </Button>
          ))}
        </div>
        <p aria-live="polite" className="pt-2 text-sm text-muted-foreground">
          {label(windowLength)} · {range} · {t('adminStats.includesToday')}
        </p>
      </CardHeader>
      <CardContent className="space-y-5 px-4 sm:px-6">
        <section aria-labelledby="admin-stats-window-summary" className="space-y-2 rounded-lg border p-3 sm:p-4">
          <h3 id="admin-stats-window-summary" className="font-semibold">{t('adminStats.windowSummary')}</h3>
          {summaryMetrics ? (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4" data-testid="admin-stats-window-metrics">
              {metrics.map(([key, title, unit]) => (
                <div key={key} className="min-w-0">
                  <dt className="text-sm text-muted-foreground">
                    {t(title)} <span className="block text-xs">{t(unit)}</span>
                  </dt>
                  <dd className="break-words text-lg font-semibold tabular-nums">
                    {key === 'generationsPerGeneratingUser'
                      ? summaryMetrics[key] === null
                        ? t('adminStats.noSample')
                        : average(summaryMetrics[key], summaryMetrics.successfulGenerations, summaryMetrics.generatingUsers)
                      : format.format(summaryMetrics[key])}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">{t('adminStats.windowGap')}</p>
          )}
          {isEmpty && <p className="text-xs text-muted-foreground">{t('adminStats.emptyNotice')}</p>}
        </section>
        <table role="table" className="block w-full table-fixed border-collapse text-left sm:table">
          <caption className="mb-2 block text-left font-semibold sm:table-caption">{t('adminStats.dailyTrend')}</caption>
          <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
            <tr role="row" className="border-b text-xs text-muted-foreground">
              <th role="columnheader" scope="col" className="w-28 py-2 pr-2 font-medium">{t('adminStats.date')}</th>
              {metrics.map(([key, title, unit]) => (
                <th role="columnheader" scope="col" key={key} className="px-2 py-2 font-medium">
                  {t(title)} <span className="block">{t(unit)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block space-y-2 sm:table-row-group sm:space-y-0 sm:divide-y">
            {days.map(day => {
              const values = day.metrics
              return (
                <tr role="row" key={day.date} className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:table-row sm:border-0 sm:p-0">
                  <th role="rowheader" scope="row" className="col-span-2 text-sm font-medium sm:py-3 sm:pr-2 sm:align-top">
                    <time dateTime={day.date} className="whitespace-nowrap">{day.date}</time>
                    {day.isPartial && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground sm:ml-0 sm:block">{t('adminStats.todayPartial')}</span>
                    )}
                  </th>
                  {values === null ? (
                    <td role="cell" colSpan={4} className="col-span-2 text-sm text-muted-foreground sm:px-2 sm:py-3">
                      {t('adminStats.historicalGap')}
                    </td>
                  ) : metrics.map(([key, title, unit], index) => {
                    const value = values[key]
                    return (
                      <td role="cell" key={key} className="min-w-0 break-words text-sm tabular-nums sm:px-2 sm:py-3 sm:align-top">
                        <div aria-hidden="true" className="text-xs text-muted-foreground sm:hidden">
                          {t(title)} <span className="block">{t(unit)}</span>
                        </div>
                        <div className="font-semibold">
                          {value === null ? t('adminStats.noSample') : key === 'generationsPerGeneratingUser'
                            ? average(value, values.successfulGenerations, values.generatingUsers)
                            : format.format(value)}
                        </div>
                        {value !== null && value > 0 && (
                          <div aria-hidden="true" className="mt-1.5 h-1 rounded-full bg-muted">
                            <div className="h-full min-w-px rounded-full bg-primary/70" style={{ width: `${value / maxima[index] * 100}%` }} />
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
