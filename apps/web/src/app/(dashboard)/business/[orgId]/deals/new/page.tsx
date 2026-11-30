'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useWorkspace } from '@/features/business/workspace-context';
import { DealForm } from '@/features/deals/deal-form';

export default function NewDealPage() {
  const { ws } = useWorkspace();
  return (
    <div>
      <Link href={`/business/${ws.organization.id}/deals`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Deals</Link>
      <h2 className="mb-6 text-xl font-bold text-white">New deal</h2>
      <DealForm />
    </div>
  );
}
