'use client'

import Link from 'next/link'
import { useTranslation } from '@/hooks/use-translation'

export default function GalleryNotFound() {
  const { t } = useTranslation()
  return (
    <main className="container mx-auto max-w-4xl space-y-4 px-4 py-8">
      <h1 className="text-lg font-semibold">{t('gallery.imageNotFound')}</h1>
      <Link href="/gallery" prefetch={false} className="text-sm hover:text-primary">{t('gallery.myGallery')}</Link>
    </main>
  )
}
