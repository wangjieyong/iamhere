'use client'

import Link from 'next/link'
import { AlertCircle, Camera, RefreshCw, ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useTranslation } from '@/hooks/use-translation'

export function AdminUnavailable() {
  const { t } = useTranslation()

  const handleRefresh = () => {
    window.location.reload()
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-white/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link
              href="/settings"
              prefetch={false}
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              ← {t('adminStats.backToSettings')}
            </Link>
            <div className="flex items-center space-x-2">
              <ShieldAlert className="h-5 w-5 text-primary" aria-hidden="true" />
              <h1 className="text-xl font-semibold">{t('adminStats.title')}</h1>
            </div>
          </div>
          <Link
            href="/"
            className="flex items-center space-x-2 font-semibold text-base hover:opacity-80 transition-opacity"
          >
            <Camera className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>SnapThere</span>
          </Link>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2 text-lg text-destructive">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              <span>{t('adminStats.unavailableTitle')}</span>
            </CardTitle>
            <CardDescription>{t('adminStats.unavailableDesc')}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" variant="outline" onClick={handleRefresh}>
              <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
              {t('adminStats.refresh')}
            </Button>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
