'use client';

import { DEAL_TYPE_META, type DealTypeName } from '@solaris/validation';
import { Check, ClipboardList, Loader2, MessageSquare, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useWorkspace } from '@/features/business/workspace-context';
import { api, ApiError } from '@/lib/api';
import { cn, formatDate } from '@/lib/format';

interface App {
  id: string;
  status: 'SUBMITTED' | 'APPROVED' | 'DECLINED' | 'WITHDRAWN';
  details: { fullName: string; phone: string; state: string; city: string; address: string; useCase: string; employment?: string; monthlyIncomeRange?: string };
  conversationId: string | null;
  createdAt: string;
  decisionNote: string | null;
  deal: { id: string; title: string; type: DealTypeName };
  customer: { firstName: string; lastName: string };
  plan: { id: string; reference: string; status: string } | null;
}

const INCOME: Record<string, string> = { UNDER_100K: '< ₦100k', '100K_300K': '₦100k–300k', '300K_700K': '₦300k–700k', '700K_1_5M': '₦700k–1.5M', OVER_1_5M: '> ₦1.5M' };

export default function ApplicationsPage() {
  const { ws } = useWorkspace();
  const orgId = ws.organization.id;
  const [filter, setFilter] = useState<'SUBMITTED' | ''>('SUBMITTED');
  const [rows, setRows] = useState<App[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setRows(null);
    api<App[]>(`/organizations/${orgId}/deal-applications${filter ? `?status=${filter}` : ''}`).then((r) => setRows(r.data)).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load applications'));
  }, [orgId, filter]);
  useEffect(load, [load]);

  async function decide(a: App, decision: 'APPROVE' | 'DECLINE') {
    const note = window.prompt(decision === 'APPROVE' ? 'Optional note to the customer:' : 'Reason (shared with the customer):');
    if (note === null) return;
    setBusy(a.id);
    setError(null);
    try {
      await api(`/organizations/${orgId}/deal-applications/${a.id}/decision`, { method: 'POST', body: { decision, ...(note ? { note } : {}) } });
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Applications</h2>
          <p className="mt-1 text-sm text-ink-400">Customers applying for your pay-as-you-go, instalment and metered deals, and group-buy sign-ups. Approving a plan application sends the customer a plan to accept.</p>
        </div>
        <div className="flex gap-1 self-start rounded-full bg-ink-900/70 p-1">
          {(['SUBMITTED', ''] as const).map((f) => (
            <button key={f || 'all'} type="button" onClick={() => setFilter(f)} className={cn('rounded-full px-3 py-1.5 text-xs font-semibold', filter === f ? 'bg-white text-ink-950' : 'text-ink-300')}>{f ? 'To review' : 'All'}</button>
          ))}
        </div>
      </div>
      {error && <p className="mt-4 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {rows === null && <div className="grid h-32 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-ink-400" /></div>}
      {rows?.length === 0 && <div className="mt-6 rounded-2xl border border-dashed border-white/10 p-10 text-center text-sm text-ink-400"><ClipboardList className="mx-auto mb-3 h-8 w-8" /> Nothing to review.</div>}
      <div className="mt-4 divide-y divide-white/[0.06]">
        {rows?.map((a) => (
          <div key={a.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white">{a.details.fullName} <span className="font-normal text-ink-400">· {DEAL_TYPE_META[a.deal.type].short} · {a.deal.title}</span></p>
              <p className="text-xs text-ink-400">
                {a.details.city}, {a.details.state} · {a.details.useCase.toLowerCase()}
                {a.details.employment ? ` · ${a.details.employment.toLowerCase().replace('_', ' ')}` : ''}
                {a.details.monthlyIncomeRange ? ` · income ${INCOME[a.details.monthlyIncomeRange]}` : ''} · {a.details.phone} · {formatDate(a.createdAt)}
              </p>
              {a.plan && <Link href={`/plans/${a.plan.id}`} className="mt-1 inline-block text-xs font-semibold text-sun-300 hover:underline">Plan {a.plan.reference} · {a.plan.status.toLowerCase().replace('_', ' ')}</Link>}
              {a.status !== 'SUBMITTED' && !a.plan && <p className="mt-1 text-xs text-ink-400">{a.status.toLowerCase()}{a.decisionNote ? ` — ${a.decisionNote}` : ''}</p>}
            </div>
            <div className="flex gap-2">
              {a.conversationId && <Link href={`/messages?c=${a.conversationId}&inbox=${orgId}`} className="btn btn-ghost px-2.5" aria-label="Chat"><MessageSquare className="h-4 w-4" /></Link>}
              {a.status === 'SUBMITTED' && (
                <>
                  <button type="button" disabled={busy === a.id} onClick={() => decide(a, 'DECLINE')} className="btn btn-secondary px-3 py-2"><X className="h-4 w-4" /> Decline</button>
                  <button type="button" disabled={busy === a.id} onClick={() => decide(a, 'APPROVE')} className="btn btn-primary px-3 py-2">{busy === a.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve</button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
