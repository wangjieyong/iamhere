import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { verifyAdminAccess } from '@/lib/admin-auth'
import { AdminStats } from './AdminStats'
import { AdminUnavailable } from './AdminUnavailable'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export const metadata: Metadata = {
  title: 'Admin Statistics | SnapThere',
  robots: {
    index: false,
    follow: false,
  },
}

export default async function AdminStatsPage() {
  const auth = await verifyAdminAccess()

  if (auth.status === 'unauthenticated') {
    redirect('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
  }

  if (auth.status === 'forbidden') {
    notFound()
  }

  if (auth.status === 'unavailable') {
    return <AdminUnavailable />
  }

  return <AdminStats />
}
