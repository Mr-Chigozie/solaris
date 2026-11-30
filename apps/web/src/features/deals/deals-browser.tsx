'use client';

import { DEAL_TYPE_META, DEAL_TYPES, type DealTypeName } from '@solaris/validation';
import { Loader2, Search, Sparkles, Store } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { stateLabel, useStates } from '@/features/marketplace/states';
import { useSiteConfig } from '@/features/site/site-config-context';
import { api } from '@/lib/api';
import { cn } from '@/lib/format';
import { DEAL_ICON, DealCard } from './deal-card';
import type { DealCardData } from './types';

const FINANCING: DealTypeName[] = ['PAYG', 'INSTALLMENT', 'METERED'];

export function DealsBrowser() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const states = useStates();
  const { features } = useSiteConfig();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [deals, setDeals] = useState<DealCardData[] | null>(null);
  const type = params.get('type') as DealTypeName | null;
  const types = DEAL_TYPES.filter((t) => features.financing || !FINANCING.includes(t));

  const setParam = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if ((params.get('q') ?? '') !== q) setParam({ q });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    setDeals(null);
    const qs = new URLSearchParams(params.toString());
    qs.set('pageSize', '48');
    api<DealCardData[]>(`/deals?${qs}`).then((r) => setDeals(r.data)).catch(() => setDeals([]));
  }, [params]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
      <header className="max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-volt-400">Deals & offers</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">Solar you can afford — on your terms</h1>
        <p className="mt-3 text-ink-300">
          Package prices, discounts and flexible ways to pay from verified sellers and installers
          {features.financing ? ' — including pay-small-small, instalments and metered energy with no big upfront cost' : ''}. Every financing offer shows the total you’ll pay versus the cash price.
        </p>
      </header>

      {features.financing && !type && (
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {FINANCING.map((t) => {
            const I = DEAL_ICON[t];
            return (
              <button key={t} type="button" onClick={() => setParam({ type: t })} className="card flex items-start gap-3 p-4 text-left transition hover:border-white/15">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-volt-500/15 text-volt-300"><I className="h-5 w-5" /></span>
                <span>
                  <span className="block font-bold text-white">{DEAL_TYPE_META[t].label}</span>
                  <span className="block text-xs text-ink-400">{DEAL_TYPE_META[t].blurb}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input className="field py-3 pl-10" placeholder="Search deals…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search deals" />
        </div>
        <select className="field sm:w-60" value={params.get('state') ?? ''} onChange={(e) => setParam({ state: e.target.value || null })} aria-label="Your state">
          <option value="">All states</option>
          {states.map((s) => <option key={s.stateCode} value={s.state}>{stateLabel(s.state)}</option>)}
        </select>
      </div>

      <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
        <Chip active={!type} onClick={() => setParam({ type: null })}><Sparkles className="h-3.5 w-3.5" /> All deals</Chip>
        {types.map((t) => {
          const I = DEAL_ICON[t];
          return <Chip key={t} active={type === t} onClick={() => setParam({ type: t })}><I className="h-3.5 w-3.5" /> {DEAL_TYPE_META[t].short}</Chip>;
        })}
      </div>

      {type && <p className="mt-4 text-sm text-ink-300">{DEAL_TYPE_META[type].blurb}</p>}

      {deals === null ? (
        <div className="grid h-64 place-items-center"><Loader2 className="h-6 w-6 animate-spin text-ink-400" /></div>
      ) : deals.length === 0 ? (
        <div className="card mt-6 p-10 text-center">
          <p className="font-semibold text-white">No deals here yet</p>
          <p className="mt-1 text-sm text-ink-400">Check back soon — or if you sell or install solar, publish an offer.</p>
          <Link href="/business" className="btn btn-secondary mt-6"><Store className="h-4 w-4" /> Create a deal</Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{deals.map((d) => <DealCard key={d.id} d={d} />)}</div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition', active ? 'bg-white text-ink-950' : 'bg-white/[0.05] text-ink-300 hover:bg-white/[0.09]')}>
      {children}
    </button>
  );
}
