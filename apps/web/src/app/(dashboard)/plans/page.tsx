'use client';

import { Loader2, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PLAN_STATUS_STYLE, type PlanSummary } from '@/features/deals/types';
import { OrgAvatar } from '@/features/marketplace/cards';
import { api } from '@/lib/api';
import { cn, formatDate, formatNaira } from '@/lib/format';

const TYPE_LABEL = { INSTALLMENT: 'Instalments', PAYG: 'Pay-as-you-go', METERED: 'Metered energy' } as const;

export default function PlansPage() {
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  useEffect(() => {
    api<PlanSummary[]>('/plans').then((r) => setPlans(r.data)).catch(() => setPlans([]));
  }, []);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-extrabold tracking-tight text-white">Payment plans</h1>
      <p className="mt-1 text-ink-400">Your instalment, pay-as-you-go and metered energy plans.</p>
      <div className="card mt-6 divide-y divide-white/[0.06] p-0">
        {plans === null && <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ink-400" /></div>}
        {plans?.length === 0 && (
          <div className="p-10 text-center text-sm text-ink-400">
            <Wallet className="mx-auto mb-3 h-8 w-8" />
            No plans yet. Browse <Link href="/deals?type=PAYG" className="text-sun-300 underline">pay-as-you-go</Link> and <Link href="/deals?type=INSTALLMENT" className="text-sun-300 underline">instalment</Link> deals.
          </div>
        )}
        {plans?.map((p) => (
          <Link key={p.id} href={`/plans/${p.id}`} className="flex items-center gap-4 p-4 hover:bg-white/[0.03] sm:p-5">
            {p.organization && <OrgAvatar org={p.organization} size={40} />}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-white">{p.deal.title}</p>
              <p className="text-xs text-ink-400">
                {TYPE_LABEL[p.type]} · {p.organization?.name}
                {p.health.nextDueAt ? ` · next ${formatNaira(p.health.nextDueAmount ?? 0)} on ${formatDate(p.health.nextDueAt)}` : ''}
                {p.type === 'PAYG' && p.paidThrough && p.status === 'ACTIVE' ? ` · paid through ${formatDate(p.paidThrough)}` : ''}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm font-bold text-white">{formatNaira(p.amountPaid)}{p.totalPayable ? <span className="font-normal text-ink-400"> / {formatNaira(p.totalPayable)}</span> : null}</p>
              <span className={cn('mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold', p.health.overdueCount > 0 ? 'bg-red-500/15 text-red-200' : PLAN_STATUS_STYLE[p.status].className)}>
                {p.health.overdueCount > 0 ? 'Payment overdue' : PLAN_STATUS_STYLE[p.status].label}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
