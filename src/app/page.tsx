import type { Metadata } from 'next';
import { AccountDeletionNotice } from '@/components/account-deletion-notice';
import { LandingPage } from '@/components/landing/landing-page';
import { getBaseUrl } from '@/lib/site';

export function generateMetadata(): Metadata {
  return {
    alternates: {
      canonical: getBaseUrl(),
    },
  };
}

export default function Home() {
  return <><AccountDeletionNotice /><LandingPage /></>;
}
