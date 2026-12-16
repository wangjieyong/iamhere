import { NextResponse } from 'next/server'
import { ADMIN_PRIVATE_CACHE_HEADERS, verifyAdminAccess } from '@/lib/admin-auth'
import { getAdminStats } from '@/lib/admin-stats'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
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

    const stats = await getAdminStats()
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
