import { getServerSession } from 'next-auth/next'
import { NextResponse } from 'next/server'
import { authOptions } from './auth'
import { prisma } from './prisma'
import { PRIVATE_IMAGE_CACHE_CONTROL } from './private-image-headers'

export async function activeImageUser() {
  const session = await getServerSession(authOptions)
  const id = session?.user?.id
  if (!id) return null
  return (await prisma.user.findUnique({ where: { id }, select: { id: true } }))?.id ?? null
}

export const imageDetailsSelect = { id: true, location: true, createdAt: true } as const

export const privateImageHeaders = {
  'Cache-Control': PRIVATE_IMAGE_CACHE_CONTROL,
  'Vary': 'Cookie',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow',
}

export function imageJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: privateImageHeaders })
}

export function imageError(status: number, code: string) {
  return imageJson({ success: false, error: { code } }, status)
}

export function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  const site = request.headers.get('sec-fetch-site')
  return (!site || site === 'same-origin' || site === 'none') &&
    (origin === null || origin === new URL(request.url).origin)
}
