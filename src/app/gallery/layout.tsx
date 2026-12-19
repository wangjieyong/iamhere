import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'SnapThere',
  description: null,
  alternates: null,
  robots: { index: false, follow: false },
  openGraph: null,
  twitter: null,
}

export default function GalleryLayout({ children }: { children: ReactNode }) {
  return children
}
