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
          className={`${styles.dialogContent} fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-[680px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#11131b] text-[#f7f6f2] shadow-2xl focus:outline-none`}
          data-testid="showcase-dialog"
        >
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/10 p-4 sm:p-5">
            <div className="min-w-0">
              <Dialog.Title className="text-base font-semibold sm:text-lg">
                {t('landing.dialog.title')}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs text-[#9aa3b5] sm:text-sm">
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
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5"
              data-testid="showcase-dialog-body"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <figure>
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-white/10">
                    <Image
                      src={destination.beforeImage}
                      alt={formatMessage(t('landing.dialog.originalAlt'), { destination: name })}
                      fill
                      sizes="(max-width: 640px) 100vw, 320px"
                      className="object-cover"
                    />
                  </div>
                  <figcaption className={`${styles.dialogCaption} ${styles.mono} mt-2`}>
                    {t('landing.dialog.originalLabel')}
                  </figcaption>
                </figure>
                <figure>
                  <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-white/10">
                    <Image
                      src={destination.image}
                      alt={formatMessage(t('landing.hero.stageAlt'), { destination: name })}
                      fill
                      sizes="(max-width: 640px) 100vw, 320px"
                      className="object-cover"
                    />
                  </div>
                  <figcaption className={`${styles.dialogCaption} ${styles.dialogCaptionResult} ${styles.mono} mt-2`}>
                    {formatMessage(t('landing.dialog.resultLabel'), { destination: name })}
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
