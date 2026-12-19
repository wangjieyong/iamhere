'use client'

import { useEffect, useState } from 'react'
import { useTranslation } from '@/hooks/use-translation'

export function AccountDeletionNotice() {
  const { t } = useTranslation()
  const [status, setStatus] = useState('')
  useEffect(() => {
    try {
      const value = sessionStorage.getItem('private-image-account-deletion')
      sessionStorage.removeItem('private-image-account-deletion')
      if (value === 'pending' || value === 'complete') setStatus(value)
    } catch {
      // Storage can be disabled by the browser.
    }
  }, [])
  if (!status) return null
  return (
    <p role="status" className="bg-accent px-4 py-2 text-center text-sm">
      {t(status === 'pending' ? 'settings.cleanupPending' : 'settings.accountDeleted')}
    </p>
  )
}
