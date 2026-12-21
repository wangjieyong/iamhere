'use client'

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { getSession, useSession } from 'next-auth/react'

const SESSION_EVENT = 'private-image-session-changed'

export function broadcastPrivateImageRefresh(action: 'refresh' | 'signout' = 'refresh') {
  try {
    localStorage.setItem(SESSION_EVENT, `${action}:${crypto.randomUUID()}`)
  } catch {
    // The originating tab still handles updates when storage is unavailable.
  }
}

export function invalidatePrivateImages(action: 'refresh' | 'signout' = 'refresh') {
  window.dispatchEvent(new CustomEvent(SESSION_EVENT, { detail: action }))
  broadcastPrivateImageRefresh(action)
}

export async function imageSessionMatches(userId: string, signal?: AbortSignal) {
  if (signal?.aborted) return false
  const session = await getSession({ broadcast: false })
  if (sessionOwner(session?.user) !== userId || signal?.aborted) return false
  const response = await fetch('/api/gallery', { method: 'HEAD', cache: 'no-store', signal })
  return response.ok && !signal?.aborted
}

function sessionOwner(user: { name?: string | null } | null | undefined) {
  const id = (user as { id?: unknown } | null | undefined)?.id
  return typeof id === 'string' && id ? id : null
}

type Scope = { userId: string; signal: AbortSignal }

export function PrivateImageSession({ children, fallback, retainWhileHidden = false }: {
  children: (scope: Scope) => ReactNode
  fallback?: ReactNode
  retainWhileHidden?: boolean
}) {
  const { data: session, status } = useSession()
  const userId = status === 'authenticated' ? sessionOwner(session?.user) : null
  const [scope, setScope] = useState<{ userId: string; controller: AbortController; generation: number } | null>(null)
  const generation = useRef(0)
  const region = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!userId) {
      setScope(null)
      return
    }
    let current: AbortController | null = null
    let revision = 0
    let disposed = false

    const cover = () => {
      revision++
      if (region.current) region.current.hidden = true
    }
    const conceal = () => {
      cover()
      current?.abort()
      current = null
      setScope(null)
    }
    const open = () => {
      if (document.visibilityState === 'hidden') return
      current = new AbortController()
      setScope({ userId, controller: current, generation: ++generation.current })
    }
    const revalidate = async () => {
      if (document.visibilityState === 'hidden') return
      const revisionAtStart = ++revision
      try {
        const matches = await imageSessionMatches(userId)
        if (disposed || revisionAtStart !== revision) return
        if (!matches) {
          conceal()
        } else if (!current) {
          open()
        } else if (region.current) {
          region.current.hidden = false
        }
      } catch {
        if (!disposed && revisionAtStart === revision) conceal()
      }
    }
    const visibility = () => {
      if (document.visibilityState === 'hidden') {
        if (retainWhileHidden) cover()
        else conceal()
      } else {
        void revalidate()
      }
    }
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) void revalidate()
    }
    const invalidate = (event: Event) => {
      conceal()
      if ((event as CustomEvent).detail !== 'signout') void revalidate()
    }
    const storage = (event: StorageEvent) => {
      if (retainWhileHidden && event.key === 'nextauth.message') {
        try {
          // A routine session read in another tab still requires verification on resume.
          if (JSON.parse(event.newValue ?? 'null')?.data?.trigger === 'getSession') {
            cover()
            void revalidate()
            return
          }
        } catch {
          // Malformed notifications still invalidate the scope below.
        }
      }
      if (event.key === SESSION_EVENT || event.key === 'nextauth.message') {
        conceal()
        if (!event.newValue?.startsWith('signout:')) void revalidate()
      }
    }

    open()
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', conceal)
    window.addEventListener('pageshow', show)
    window.addEventListener('focus', revalidate)
    window.addEventListener(SESSION_EVENT, invalidate)
    window.addEventListener('storage', storage)
    return () => {
      disposed = true
      current?.abort()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', conceal)
      window.removeEventListener('pageshow', show)
      window.removeEventListener('focus', revalidate)
      window.removeEventListener(SESSION_EVENT, invalidate)
      window.removeEventListener('storage', storage)
    }
  }, [userId, retainWhileHidden])

  const ready = scope && scope.userId === userId && !scope.controller.signal.aborted ? scope : null
  useLayoutEffect(() => {
    if (ready && region.current) region.current.hidden = false
  }, [ready])

  if (!ready) return fallback
  return <div ref={region} key={ready.generation}>{children({ userId: ready.userId, signal: ready.controller.signal })}</div>
}
