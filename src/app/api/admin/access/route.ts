import { NextResponse } from 'next/server'
import { ADMIN_PRIVATE_CACHE_HEADERS, verifyAdminAccess } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  try {
    const auth = await verifyAdminAccess()

    if (auth.status === 'authorized') {
      return new NextResponse(null, {
        status: 204,
        headers: ADMIN_PRIVATE_CACHE_HEADERS,
      })
    }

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

    return NextResponse.json(
      { error: 'UNAVAILABLE' },
      { status: 503, headers: ADMIN_PRIVATE_CACHE_HEADERS }
    )
  } catch {
    return NextResponse.json(
      { error: 'UNAVAILABLE' },
      { status: 503, headers: ADMIN_PRIVATE_CACHE_HEADERS }
    )
  }
}
