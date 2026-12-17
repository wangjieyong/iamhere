import { NextResponse } from 'next/server'
import { ADMIN_PRIVATE_CACHE_HEADERS, verifyAdminAccess } from '@/lib/admin-auth'
import { readWebsiteVisits } from '@/lib/vercel-website-visits'
import type { WebsiteVisitError } from '@/lib/website-visits'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const statusByError: Record<WebsiteVisitError, number> = {
  UNAVAILABLE: 503,
  NOT_CONFIGURED: 503,
  TIMEOUT: 504,
  UPSTREAM_DENIED: 502,
  RATE_LIMITED: 429,
  NO_DATA: 503,
  INVALID_DATA: 502,
  UPSTREAM_UNAVAILABLE: 502,
}

function json(body: object, status: number) {
  return NextResponse.json(body, { status, headers: ADMIN_PRIVATE_CACHE_HEADERS })
}

export async function GET(request: Request) {
  try {
    const auth = await verifyAdminAccess()
    if (auth.status === 'unauthenticated') return json({ error: 'UNAUTHENTICATED' }, 401)
    if (auth.status === 'forbidden') return json({ error: 'FORBIDDEN' }, 403)
    if (auth.status !== 'authorized') return json({ error: 'UNAVAILABLE' }, 503)

    const result = await readWebsiteVisits(request.signal)
    if ('error' in result) return json(result, statusByError[result.error])
    return json(result.visits, 200)
  } catch {
    return json({ error: 'UNAVAILABLE' }, 503)
  }
}
