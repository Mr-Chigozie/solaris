'use client';

import { DEAL_TYPE_META, PERIOD_LABEL, type DealTypeName } from '@solaris/validation';
import { Check, ExternalLink, Loader2, Pause, Star, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { Financing } from '@/features/deals/types';
import { api, ApiError } from '@/lib/api';
import { cn, formatDate, formatNaira } from '@/lib/format';

interface Row {
  id: string;
  type: DealTypeName;
  status: string;
  title: string;
  summary: string;
  terms: Record<string, unknown>;
  licenceRef: string | null;
  licenceAttestedAt: string | null;
  reviewNote: string | null;
  isFeatured: boolean;
  updatedAt: string;
  organization: { id: string; name: string; slug: string; verification: string; payoutsConnected: boolean };
  financing: Financing | null;
}

const FILTERS = [['PENDING_REVIEW', 'Waiting for review'], ['ACTIVE', 'Live'], ['REJECTED', 'Rejected'], ['PAUSED', 'Paused'], ['ALL', 'All']] as const;

export function DealsReview() {
  const [filter, setFilter] = useState<string>('PENDING_REVIEW');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setRows(null);
    api<Row[]>(`/admin/deals?status=${filter}`).then((r) => setRows(r.data)).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load deals'));
  }, [filter]);
  useEffect(load, [load]);

  async function review(d: Row, decision: 'APPROVE' | 'REJECT' | 'PAUSE') {
    const note = window.prompt(decision === 'APPROVE' ? 'Optional review note (audit log):' : 'Reason (shown to the vendor):');
    if (note === null) return;
    setBusy(d.id);
    try {
      await api(`/admin/deals/${d.id}/review`, { method: 'POST', body: { decision, ...(note ? { note } : {}) } });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Review failed');
    } finally {
      setBusy(null);
    }
  }

  async function feature(d: Row) {
    setBusy(d.id);
    await api(`/admin/deals/${d.id}/curation`, { method: 'PATCH', body: { isFeatured: !d.isFeatured } }).catch(() => undefined);
    setBusy(null);
    load();
  }

  return (
    <section className="card p-5 sm:p-6">
      <h2 className="text-lg font-bold text-white">Deals review</h2>
      <p className="mt-1 text-sm text-ink-400">Instalment, pay-as-you-go and metered offers need approval. Check the licence reference, that the terms are clear and fair, and that the total cost is disclosed honestly.</p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {FILTERS.map(([v, l]) => (
          <button key={v} type="button" onClick={() => setFilter(v)} className={cn('rounded-full px-3 py-1.5 text-xs font-semibold', filter === v ? 'bg-white text-ink-950' : 'bg-white/[0.05] text-ink-300')}>{l}</button>
        ))}
      </div>
      {error && <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {rows === null && <div className="grid h-32 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ink-400" /></div>}
      {rows?.length === 0 && <p className="py-10 text-center text-sm text-ink-400">Nothing here.</p>}
      <div className="mt-4 space-y-3">
        {rows?.map((d) => (
          <article key={d.id} className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-400">{DEAL_TYPE_META[d.type].label} · {d.status.replace('_', ' ').toLowerCase()} · updated {formatDate(d.updatedAt)}</p>
                <h3 className="mt-1 font-bold text-white">{d.title}</h3>
                <p className="text-sm text-ink-300">{d.summary}</p>
                <p className="mt-2 text-xs text-ink-400">
                  {d.organization.name} ({d.organization.verification.toLowerCase()}) · payouts {d.organization.payoutsConnected ? 'connected' : 'NOT connected'} · licence {d.licenceRef ?? '—'}
                  {d.licenceAttestedAt ? ` (attested ${formatDate(d.licenceAttestedAt)})` : ''}
                </p>
                {d.financing && (
                  <p className={cn('mt-2 text-sm', d.financing.markupPercent > 40 ? 'text-red-300' : 'text-sun-200')}>
                    {formatNaira(d.financing.deposit)} + {formatNaira(d.financing.perPeriod)}/{PERIOD_LABEL[d.financing.period]} × {d.financing.periods} = {formatNaira(d.financing.totalPayable)} vs {formatNaira(d.financing.cashPrice)} cash ({d.financing.markupPercent}% more)
                  </p>
                )}
                {d.type === 'METERED' && <p className="mt-2 text-sm text-ink-300">Terms: {JSON.stringify(Object.fromEntries(Object.entries(d.terms).filter(([k]) => k !== 'type')))}</p>}
                {d.reviewNote && <p className="mt-2 text-xs text-ink-400">Note: {d.reviewNote}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {d.status === 'ACTIVE' && <Link href={`/deals/${d.id}`} target="_blank" className="btn btn-ghost px-2.5" aria-label="View"><ExternalLink className="h-4 w-4" /></Link>}
                <button type="button" disabled={busy === d.id} onClick={() => feature(d)} className={cn('btn px-3 py-2', d.isFeatured ? 'bg-sun-400/15 text-sun-200' : 'btn-secondary')}><Star className={cn('h-4 w-4', d.isFeatured && 'fill-current')} /></button>
                {['PENDING_REVIEW', 'REJECTED'].includes(d.status) && (
                  <button type="button" disabled={busy === d.id} onClick={() => review(d, 'APPROVE')} className="btn bg-volt-500/15 px-3 py-2 text-volt-300"><Check className="h-4 w-4" /> Approve</button>
                )}
                {d.status === 'PENDING_REVIEW' && <button type="button" disabled={busy === d.id} onClick={() => review(d, 'REJECT')} className="btn btn-secondary px-3 py-2"><X className="h-4 w-4" /> Reject</button>}
                {d.status === 'ACTIVE' && <button type="button" disabled={busy === d.id} onClick={() => review(d, 'PAUSE')} className="btn btn-secondary px-3 py-2"><Pause className="h-4 w-4" /> Pause</button>}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
