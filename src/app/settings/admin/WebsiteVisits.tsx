'use client'

import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTranslation } from '@/hooks/use-translation'
import {
  isWebsiteVisits,
  visitRecord,
  websiteVisitErrors,
  type WebsiteVisitError,
  type WebsiteVisits as Visits,
} from '@/lib/website-visits'

type State = { status: 'loading' } | { status: 'ready'; visits: Visits } | {
  status: 'error'; code: WebsiteVisitError
}

export function WebsiteVisits({ onDenied }: { onDenied: (status: 401 | 403) => void }) {
  const { t, locale } = useTranslation()
  const [state, setState] = useState<State>({ status: 'loading' })
  const active = useRef<AbortController | null>(null)

  const load = useCallback(async () => {
    active.current?.abort()
    const controller = new AbortController()
    active.current = controller
    const isCurrent = () => active.current === controller && !controller.signal.aborted
    setState({ status: 'loading' })

    const timeout = setTimeout(() => {
      if (!isCurrent()) return
      controller.abort()
      setState({ status: 'error', code: 'TIMEOUT' })
    }, 10_000)
    controller.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true })

    try {
      const response = await fetch('/api/admin/website-visits', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!isCurrent()) return
      if (response.status === 401 || response.status === 403) {
        onDenied(response.status)
        return
      }

      const body: unknown = await response.json()
      if (!isCurrent()) return
      if (response.status === 200) {
        setState(isWebsiteVisits(body)
          ? { status: 'ready', visits: body }
          : { status: 'error', code: 'INVALID_DATA' })
      } else {
        const error = visitRecord(body)?.error
        const code = typeof error === 'string' && Object.hasOwn(websiteVisitErrors, error)
          ? error as WebsiteVisitError
          : 'UNAVAILABLE'
        setState({ status: 'error', code })
      }
    } catch {
      if (isCurrent()) setState({ status: 'error', code: 'UNAVAILABLE' })
    } finally {
      clearTimeout(timeout)
      if (active.current === controller) active.current = null
    }
  }, [onDenied])

  useLayoutEffect(() => {
    void load()
    return () => {
      active.current?.abort()
      active.current = null
    }
  }, [load])

  const format = new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US').format

  return (
    <Card role="region" aria-labelledby="website-visits-title">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle id="website-visits-title" className="text-lg">{t('adminStats.visits.title')}</CardTitle>
        <CardDescription className="space-y-1">
          <span className="block">{t('adminStats.visits.source')}</span>
          {state.status === 'ready' && (
            <span className="block font-medium text-foreground tabular-nums">
              <time dateTime={state.visits.since}>{state.visits.since}</time>
              {' – '}
              <time dateTime={state.visits.until}>{state.visits.until}</time>
            </span>
          )}
          <span className="block">{t('adminStats.visits.window')}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
        {state.status === 'loading' && (
          <p role="status" className="text-sm text-muted-foreground">{t('adminStats.visits.loading')}</p>
        )}
        {state.status === 'error' && (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">{t(websiteVisitErrors[state.code])}</p>
            <Button variant="outline" size="sm" type="button" onClick={() => void load()}>
              {t('adminStats.visits.retry')}
            </Button>
          </div>
        )}
        {state.status === 'ready' && (
          <>
            <dl className="grid grid-cols-2 gap-2">
              <div className="rounded-md bg-muted/50 p-2 sm:p-3">
                <dt className="text-sm font-medium">{t('adminStats.visits.pageviews')}</dt>
                <dd className="break-words text-lg font-bold text-primary tabular-nums sm:text-2xl">
                  {format(state.visits.total.pageviews)}
                </dd>
              </div>
              <div className="rounded-md bg-muted/50 p-2 sm:p-3">
                <dt className="text-sm font-medium">{t('adminStats.visits.visitors')}</dt>
                <dd className="break-words text-lg font-bold text-primary tabular-nums sm:text-2xl">
                  {format(state.visits.total.visitors)}
                </dd>
              </div>
            </dl>
            <p className="mb-3 mt-2 text-xs text-muted-foreground">{t('adminStats.visits.estimation')}</p>
            <table className="w-full table-fixed border-collapse text-sm tabular-nums">
              <caption className="pb-1 text-left font-medium">{t('adminStats.visits.daily')}</caption>
              <thead className="border-b text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="w-[34%] py-1.5 text-left font-medium">{t('adminStats.visits.date')}</th>
                  <th scope="col" className="py-1.5 pl-2 text-right font-medium">{t('adminStats.visits.pageviews')}</th>
                  <th scope="col" className="py-1.5 pl-2 text-right font-medium">{t('adminStats.visits.visitors')}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {state.visits.days.map(day => (
                  <tr key={day.date}>
                    <th scope="row" className="whitespace-nowrap py-1.5 text-left text-xs font-medium sm:text-sm">
                      <time dateTime={day.date}>{day.date}</time>
                    </th>
                    <td className="break-words py-1.5 pl-2 text-right">{format(day.pageviews)}</td>
                    <td className="break-words py-1.5 pl-2 text-right">{format(day.visitors)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </CardContent>
    </Card>
  )
}
