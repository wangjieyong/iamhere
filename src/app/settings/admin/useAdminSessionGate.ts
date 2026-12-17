'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { getSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'

const MAX_TIMER_DELAY = 2_147_483_647
type Gate = 'active' | 'paused' | 'checking' | 'error' | 'denied'

export function adminUserId(user: unknown) {
  if (user && typeof user === 'object' && 'id' in user && typeof user.id === 'string') {
    return user.id.trim() || null
  }
  return null
}

export function useAdminSessionGate(userId: string, expires: string) {
  const router = useRouter()
  const [renewal, setRenewal] = useState<{ previous: string; expiry: number }>()
  const expiry = renewal?.previous === expires ? renewal.expiry : Date.parse(expires)
  const [gate, setGate] = useState<Gate>(
    () => expiry > Date.now() && (typeof document === 'undefined' || !document.hidden) ? 'active' : 'paused',
  )
  const status = useRef(gate)
  const verify = useRef<() => void>(() => {})
  const recheckExpiry = useRef<() => void>(() => {})
  const providerExpiry = useRef(expires)

  useLayoutEffect(() => {
    providerExpiry.current = expires
  }, [expires])

  const deny = useCallback((code: 401 | 403) => {
    if (status.current !== 'active') return
    status.current = 'denied'
    flushSync(() => setGate('denied'))
    router.replace(code === 401 ? '/auth/signin?callbackUrl=%2Fsettings%2Fadmin' : '/settings')
  }, [router])

  useLayoutEffect(() => {
    let generation = 0
    let verificationTimer: ReturnType<typeof setTimeout>
    let pageHidden = false
    let blurred = false

    const transition = (next: Gate) => {
      status.current = next
      setGate(next)
    }
    const pause = () => {
      if (status.current === 'denied') return
      generation += 1
      clearTimeout(verificationTimer)
      if (status.current !== 'paused') flushSync(() => transition('paused'))
    }
    const resume = () => {
      if (
        pageHidden || blurred || document.visibilityState === 'hidden' ||
        (status.current !== 'paused' && status.current !== 'error')
      ) return
      transition('checking')
      const request = ++generation
      verificationTimer = setTimeout(() => {
        generation += 1
        transition('error')
      }, 10_000)
      const finish = (session: Awaited<ReturnType<typeof getSession>>) => {
        if (request !== generation || status.current !== 'checking') return
        clearTimeout(verificationTimer)
        const freshExpiry = Date.parse(session?.expires ?? '')
        if (adminUserId(session?.user) !== userId || !(freshExpiry > Date.now())) {
          transition('error')
          return
        }
        setRenewal({ previous: providerExpiry.current, expiry: freshExpiry })
        transition('active')
      }
      void getSession({ broadcast: false }).then(finish, () => finish(null))
    }
    const onPageHide = () => {
      pageHidden = true
      pause()
    }
    const onPageShow = (event: PageTransitionEvent) => {
      pageHidden = false
      if (event.persisted) {
        blurred = false
        if (status.current === 'active') pause()
        resume()
      }
    }
    const onBlur = () => {
      blurred = true
      pause()
    }
    const onFocus = () => {
      blurred = false
      resume()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') pause()
      else resume()
    }
    const onStorage = (event: StorageEvent) => {
      // NextAuth v4 signals session changes on this key across tabs.
      if (event.key === 'nextauth.message' && event.newValue) {
        pause()
        resume()
      }
    }

    verify.current = resume
    recheckExpiry.current = () => {
      pause()
      resume()
    }
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      generation += 1
      clearTimeout(verificationTimer)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [userId])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = expiry - Date.now()
      if (remaining > 0) timer = setTimeout(schedule, Math.min(remaining, MAX_TIMER_DELAY))
      else recheckExpiry.current()
    }
    timer = setTimeout(schedule, 0)
    return () => clearTimeout(timer)
  }, [expiry])

  const visibleGate = gate === 'active' && !(expiry > Date.now()) ? 'paused' : gate
  return { gate: visibleGate, deny, retry: () => verify.current() }
}
