'use client';

import { Loader2, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useWorkspace } from '@/features/business/workspace-context';
import { PLAN_STATUS_STYLE, type PlanSummary } from '@/features/deals/types';
import { api, ApiError } from '@/lib/api';
import { cn, formatDate, formatNaira } from '@/lib/format';

const TYPE = { INSTALLMENT: 'Instalments', PAYG: 'PAYG', METERED: 'Metered' } as const;

export default function BusinessPlansPage() {
  const { ws } = useWorkspace();
  const [rows, setRows] = useState<PlanSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<PlanSummary[]>(`/organizations/${ws.organization.id}/plans`).then((r) => setRows(r.data)).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load plans'));
  }, [ws.organization.id]);

  const overdue = rows?.filter((p) => p.health.overdueCount > 0).length ?? 0;
  const collected = rows?.reduce((s, p) => s + p.amountPaid, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Active plans" value={String(rows?.filter((p) => p.status === 'ACTIVE').length ?? '—')} />
        <Stat label="Collected to date" value={rows ? formatNaira(collected) : '—'} />
        <Stat label="Plans with overdue payments" value={String(rows ? overdue : '—')} warn={overdue > 0} />
      </div>
      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold text-white">Payment plans</h2>
        <p className="mt-1 text-sm text-ink-400">SOLARIS collects payments on your behalf through Paystack (settled to your payout account), sends reminders and retries saved cards. Open a metered plan to record meter readings.</p>
        {error && <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
        {rows === null && !error && <div className="grid h-32 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ink-400" /></div>}
        {rows?.length === 0 && <div className="mt-6 rounded-2xl border border-dashed border-white/10 p-10 text-center text-sm text-ink-400"><Wallet className="mx-auto mb-3 h-8 w-8" /> No plans yet. Approve an application to create one.</div>}
        <div className="mt-4 divide-y divide-white/[0.06]">
          {rows?.map((p) => (
            <Link key={p.id} href={`/plans/${p.id}`} className="flex items-center gap-4 py-4 hover:bg-white/[0.02]">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white">{p.customer?.firstName} {p.customer?.lastName} <span className="font-normal text-ink-400">· {p.deal.title}</span></p>
                <p className="text-xs text-ink-400">
                  <span className="font-mono">{p.reference}</span> · {TYPE[p.type]}
                  {p.type === 'PAYG' && p.paidThrough ? ` · paid through ${formatDate(p.paidThrough)}` : ''}
                  {p.health.nextDueAt ? ` · next due ${formatDate(p.health.nextDueAt)}` : ''}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold text-white">{formatNaira(p.amountPaid)}</p>
                <span className={cn('mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold', p.health.overdueCount > 0 ? 'bg-red-500/15 text-red-200' : PLAN_STATUS_STYLE[p.status].className)}>
                  {p.health.overdueCount > 0 ? `${formatNaira(p.health.overdueAmount)} overdue` : PLAN_STATUS_STYLE[p.status].label}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="card p-5">
      <div className={cn('text-2xl font-extrabold', warn ? 'text-red-300' : 'text-white')}>{value}</div>
      <div className="text-xs text-ink-400">{label}</div>
    </div>
  );
}
