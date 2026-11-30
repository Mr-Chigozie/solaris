'use client';

import { DEAL_TYPE_META, type DealTypeName } from '@solaris/validation';
import { Eye, Loader2, Pause, Pencil, Play, Plus, Tag } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useWorkspace } from '@/features/business/workspace-context';
import { DEAL_ICON } from '@/features/deals/deal-card';
import type { DealHighlights } from '@/features/deals/types';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/format';

interface Row { id: string; type: DealTypeName; status: string; title: string; highlights: DealHighlights | null; reviewNote: string | null; redemptions: number; _count: { applications: number; plans: number } }

const STATUS: Record<string, { label: string; className: string }> = {
  DRAFT: { label: 'Draft', className: 'bg-white/[0.06] text-ink-300' },
  PENDING_REVIEW: { label: 'In review', className: 'bg-sky-500/15 text-sky-200' },
  ACTIVE: { label: 'Live', className: 'bg-volt-500/15 text-volt-300' },
  PAUSED: { label: 'Paused', className: 'bg-white/[0.06] text-ink-300' },
  ENDED: { label: 'Ended', className: 'bg-white/[0.06] text-ink-400' },
  REJECTED: { label: 'Changes needed', className: 'bg-red-500/15 text-red-200' },
};

export default function BusinessDealsPage() {
  const { ws } = useWorkspace();
  const orgId = ws.organization.id;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Row[]>(`/organizations/${orgId}/deals`).then((r) => setRows(r.data)).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load deals'));
  }, [orgId]);
  useEffect(load, [load]);

  async function setStatus(id: string, status: 'ACTIVE' | 'PAUSED') {
    try {
      await api(`/organizations/${orgId}/deals/${id}/status`, { method: 'POST', body: { status } });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Update failed');
    }
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Deals & offers</h2>
          <p className="mt-1 text-sm text-ink-400">Bundles, discounts, pay-as-you-go, instalments, metered energy and more. Financing and metered deals are reviewed by SOLARIS before going live.</p>
        </div>
        <Link href={`/business/${orgId}/deals/new`} className="btn btn-primary self-start"><Plus className="h-4 w-4" /> New deal</Link>
      </div>
      {error && <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {rows === null && !error && <div className="grid h-32 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ink-400" /></div>}
      {rows?.length === 0 && (
        <div className="mt-6 rounded-2xl border border-dashed border-white/10 p-10 text-center text-sm text-ink-400">
          <Tag className="mx-auto mb-3 h-8 w-8" /> No deals yet. Package a complete kit or offer pay-small-small to reach more customers.
        </div>
      )}
      <div className="mt-4 divide-y divide-white/[0.06]">
        {rows?.map((d) => {
          const I = DEAL_ICON[d.type];
          const s = STATUS[d.status] ?? STATUS.DRAFT!;
          return (
            <div key={d.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sun-400/10 text-sun-400"><I className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{d.title}</p>
                  <p className="text-xs text-ink-400">
                    {DEAL_TYPE_META[d.type].label} · {d.highlights?.headline}
                    {d._count.applications ? ` · ${d._count.applications} application${d._count.applications > 1 ? 's' : ''}` : ''}
                    <span className={cn('ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase', s.className)}>{s.label}</span>
                  </p>
                  {d.status === 'REJECTED' && d.reviewNote && <p className="mt-1 text-xs text-red-300">{d.reviewNote}</p>}
                </div>
              </div>
              <div className="flex gap-2">
                {d.status === 'ACTIVE' && ws.publiclyVisible && <Link href={`/deals/${d.id}`} target="_blank" className="btn btn-ghost px-2.5" aria-label="View live"><Eye className="h-4 w-4" /></Link>}
                {d.status === 'ACTIVE' && <button type="button" className="btn btn-ghost px-2.5" onClick={() => setStatus(d.id, 'PAUSED')} aria-label="Pause"><Pause className="h-4 w-4" /></button>}
                {d.status === 'PAUSED' && <button type="button" className="btn btn-ghost px-2.5" onClick={() => setStatus(d.id, 'ACTIVE')} aria-label="Resume"><Play className="h-4 w-4" /></button>}
                <Link href={`/business/${orgId}/deals/${d.id}`} className="btn btn-secondary px-3 py-2"><Pencil className="h-4 w-4" /> Edit</Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
