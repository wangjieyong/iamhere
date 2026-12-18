import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { activeImageUser } from '@/lib/gallery'
import { prisma } from '@/lib/prisma'
import { PrivateGalleryDetail } from './private-gallery-detail'

export const dynamic = 'force-dynamic'

const isOwnedDetail = cache(async (id: string) => {
  const userId = await activeImageUser()
  return Boolean(userId && await prisma.generatedImage.findFirst({
    where: { id, userId }, select: { id: true },
  }))
})

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!await isOwnedDetail((await params).id)) notFound()
  return {
    title: 'SnapThere',
    robots: { index: false, follow: false },
    openGraph: null,
    twitter: null,
  }
}

export default async function GalleryDetailPage({ params }: Props) {
  const { id } = await params
  if (!await isOwnedDetail(id)) notFound()
  return <PrivateGalleryDetail id={id} />
}
