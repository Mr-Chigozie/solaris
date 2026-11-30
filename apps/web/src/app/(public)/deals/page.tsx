import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { DealsBrowser } from '@/features/deals/deals-browser';
import { getSiteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Deals & offers',
  description: 'Solar deals in Nigeria: complete kits, discounts, pay-as-you-go, instalments and metered energy from verified sellers.',
};

export default async function DealsPage() {
  if (!(await getSiteConfig()).features.deals) notFound();
  return (
    <Suspense>
      <DealsBrowser />
    </Suspense>
  );
}
