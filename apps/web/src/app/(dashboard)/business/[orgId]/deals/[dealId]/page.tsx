'use client';

import type { DealTypeName } from '@solaris/validation';
import { ArrowLeft, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useWorkspace } from '@/features/business/workspace-context';
import { DealForm, type DealFormInitial } from '@/features/deals/deal-form';
import { api, ApiError } from '@/lib/api';

interface Deal {
  id: string; type: DealTypeName; status: string; title: string; summary: string; description: string | null; images: string[];
  terms: Record<string, unknown>; items: Array<{ productId: string | null; serviceId: string | null; quantity: number }>;
  endsAt: string | null; maxRedemptions: number | null; licenceRef: string | null; reviewNote: string | null;
}

export default function EditDealPage() {
  const { ws } = useWorkspace();
  const { dealId } = useParams<{ dealId: string }>();
  const [initial, setInitial] = useState<DealFormInitial | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Deal>(`/organizations/${ws.organization.id}/deals/${dealId}`)
      .then(({ data: d }) => {
        const { type: _t, ...terms } = d.terms;
        setInitial({
          id: d.id,
          type: d.type,
          title: d.title,
          summary: d.summary,
          description: d.description ?? '',
          images: d.images,
          terms,
          items: d.items.map((i) => ({ ...(i.productId ? { productId: i.productId } : { serviceId: i.serviceId! }), quantity: i.quantity })),
          endsAt: d.endsAt ? d.endsAt.slice(0, 10) : '',
          maxRedemptions: d.maxRedemptions ? String(d.maxRedemptions) : '',
          licenceRef: d.licenceRef ?? '',
          status: d.status,
          reviewNote: d.reviewNote,
        });
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load deal'));
  }, [ws.organization.id, dealId]);

  return (
    <div>
      <Link href={`/business/${ws.organization.id}/deals`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Deals</Link>
      <h2 className="mb-2 text-xl font-bold text-white">Edit deal</h2>
      <p className="mb-6 text-sm text-ink-400">Changing the terms of a reviewed deal sends it back for review. Customers already on a plan keep the terms they accepted.</p>
      {error && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {!initial && !error && <Loader2 className="h-5 w-5 animate-spin text-ink-400" />}
      {initial && <DealForm initial={initial} />}
    </div>
  );
}
