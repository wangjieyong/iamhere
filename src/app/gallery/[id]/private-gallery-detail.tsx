'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslation } from '@/hooks/use-translation'
import { PrivateImageSession } from '@/hooks/private-image-session'

type ImageDetail = { id: string; createdAt: string } & (
  { status: 'historical-placeholder' } |
  { status?: never; location: string; imageUrl: string }
)

export function PrivateGalleryDetail({ id }: { id: string }) {
  return (
    <PrivateImageSession>
      {({ signal }) => <Detail id={id} signal={signal} />}
    </PrivateImageSession>
  )
}

function Detail({ id, signal }: { id: string; signal: AbortSignal }) {
  const { t } = useTranslation()
  const [image, setImage] = useState<ImageDetail | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    const combined = AbortSignal.any([request.signal, signal])
    fetch(`/api/gallery/${encodeURIComponent(id)}`, { cache: 'no-store', signal: combined })
      .then(async response => {
        if (!response.ok) throw new Error('Image unavailable')
        const details = await response.json()
        if (!combined.aborted) setImage(details)
      })
      .catch(() => { if (!combined.aborted) setFailed(true) })
    return () => request.abort()
  }, [id, signal])

  return (
    <main className="container mx-auto max-w-4xl px-4 py-8">
      <Link href="/gallery" prefetch={false} className="text-sm hover:text-primary">{t('gallery.myGallery')}</Link>
      {failed && <p role="alert">{t('gallery.imageNotFound')}</p>}
      {image && (
        <article className="mt-6 space-y-3">
          {image.status === 'historical-placeholder' ? (
            <p>{t('gallery.historicalPlaceholder')}</p>
          ) : (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- this request must carry the current session */}
              <img src={image.imageUrl} alt={t('gallery.aiGeneratedImage')} className="w-full rounded-lg border" />
              <p>{image.location}</p>
            </>
          )}
          <p className="text-sm text-muted-foreground">{new Date(image.createdAt).toLocaleString()}</p>
          {image.status !== 'historical-placeholder' && (
            <a href={`${image.imageUrl}&download=1`} className="text-sm hover:text-primary">{t('gallery.download')}</a>
          )}
        </article>
      )}
    </main>
  )
}
