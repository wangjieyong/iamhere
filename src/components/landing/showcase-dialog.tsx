import Image from 'next/image'
import * as Dialog from '@radix-ui/react-dialog'
import { useTranslation } from '@/hooks/use-translation'
import type { ShowcaseDestination } from '@/lib/showcase-data'
import { formatMessage } from './landing-utils'
import styles from './landing.module.css'

interface ShowcaseDialogProps {
  destination: ShowcaseDestination | null
  onOpenChange: (open: boolean) => void
}

/** 原图 vs 成片高清对比弹窗（Radix Dialog），供 Hero 与四城矩阵复用 */
export function ShowcaseDialog({ destination, onOpenChange }: ShowcaseDialogProps) {
  const { t, locale } = useTranslation()
  const open = destination !== null && !!destination.beforeImage

  if (!destination) {
    return (
      <Dialog.Root open={false} onOpenChange={onOpenChange}>
        <Dialog.Portal />
      </Dialog.Root>
    )
  }

  const name = destination.name[locale]

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm" />
        <Dialog.Content
          className={`${styles.dialogContent} fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#11131b] text-[#f4f1ea] shadow-2xl focus:outline-none`}
          data-testid="showcase-dialog"
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 p-4 sm:p-6">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold sm:text-xl">
                {formatMessage(t('landing.dialog.title'), { destination: name })}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-[#a0a6b3] sm:text-sm">
                {t('landing.dialog.description')}
              </Dialog.Description>
            </div>
            <Dialog.Close
              className={`${styles.ghostButton} flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm`}
              aria-label={t('landing.dialog.close')}
            >
              ✕
            </Dialog.Close>
          </div>

          {destination.beforeImage && (
            <div
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6"
              data-testid="showcase-dialog-body"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <figure>
                  <div className="relative aspect-[4/3] max-h-[38vh] w-full overflow-hidden rounded-xl border border-white/10 sm:aspect-[4/5] sm:max-h-none">
                    <Image
                      src={destination.beforeImage}
                      alt={formatMessage(t('landing.dialog.originalAlt'), { destination: name })}
                      fill
                      sizes="(max-width: 640px) 100vw, 50vw"
                      className="object-cover"
                    />
                  </div>
                  <figcaption className="mt-2 text-xs font-medium tracking-wide text-[#a0a6b3]">
                    {t('landing.dialog.originalLabel')}
                  </figcaption>
                </figure>
                <figure>
                  <div className="relative aspect-[4/3] max-h-[38vh] w-full overflow-hidden rounded-xl border border-white/10 sm:aspect-[4/5] sm:max-h-none">
                    <Image
                      src={destination.image}
                      alt={formatMessage(t('landing.hero.stageAlt'), { destination: name })}
                      fill
                      sizes="(max-width: 640px) 100vw, 50vw"
                      className="object-cover"
                    />
                  </div>
                  <figcaption className="mt-2 text-xs font-medium tracking-wide text-[#f5a524]">
                    {t('landing.dialog.resultLabel')}
                  </figcaption>
                </figure>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
