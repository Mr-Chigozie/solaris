'use client';

import { DEAL_TYPE_META, DEAL_TYPES, financingSummary, PERIOD_LABEL, REGULATED_DEAL_TYPES, type DealTerms, type DealTypeName } from '@solaris/validation';
import { Info, Loader2, Minus, Plus, ShieldAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { MultiImageUpload } from '@/features/business/image-upload';
import { useWorkspace } from '@/features/business/workspace-context';
import type { ProductCardData, ServiceData } from '@/features/marketplace/types';
import { useSiteConfig } from '@/features/site/site-config-context';
import { api, ApiError } from '@/lib/api';
import { cn, formatNaira } from '@/lib/format';
import { DEAL_ICON } from './deal-card';

type Field =
  | { key: string; label: string; kind: 'money' | 'number' | 'percent'; hint?: string; optional?: boolean }
  | { key: string; label: string; kind: 'text'; hint?: string; optional?: boolean; long?: boolean }
  | { key: string; label: string; kind: 'bool'; hint?: string }
  | { key: string; label: string; kind: 'select'; options: Array<[string, string]>; hint?: string }
  | { key: string; label: string; kind: 'multi'; options: Array<[string, string]> };

const FIELDS: Record<DealTypeName, Field[]> = {
  DISCOUNT: [
    { key: 'kind', label: 'Discount type', kind: 'select', options: [['PERCENT', 'Percentage'], ['AMOUNT', 'Fixed amount (₦)']] },
    { key: 'value', label: 'Discount value', kind: 'number', hint: 'e.g. 15 for 15%, or 50000 for ₦50,000' },
    { key: 'appliesTo', label: 'Applies to', kind: 'select', options: [['SELECTED', 'Selected items (below)'], ['ALL_PRODUCTS', 'All products'], ['ALL_SERVICES', 'All services'], ['EVERYTHING', 'Everything']] },
    { key: 'minOrder', label: 'Minimum order (₦)', kind: 'money', optional: true },
    { key: 'code', label: 'Promo code', kind: 'text', optional: true },
  ],
  BUNDLE: [
    { key: 'bundlePrice', label: 'Package price (₦)', kind: 'money', hint: 'Customers see the saving vs buying the items separately' },
    { key: 'systemSizeKva', label: 'System size (kVA)', kind: 'number', optional: true },
    { key: 'includesInstallation', label: 'Installation included', kind: 'bool' },
    { key: 'includesDelivery', label: 'Delivery included', kind: 'bool' },
  ],
  FREE_EXTRA: [
    { key: 'extra', label: 'What’s free', kind: 'select', options: [['INSTALLATION', 'Installation'], ['DELIVERY', 'Delivery'], ['SITE_SURVEY', 'Site survey'], ['MAINTENANCE', 'Maintenance'], ['OTHER', 'Other']] },
    { key: 'details', label: 'Details', kind: 'text', hint: 'e.g. Free installation within Lagos for any 3.5kVA+ system' },
    { key: 'minOrder', label: 'Minimum order (₦)', kind: 'money', optional: true },
  ],
  INSTALLMENT: [
    { key: 'cashPrice', label: 'Cash price (₦)', kind: 'money' },
    { key: 'depositAmount', label: 'Deposit (₦)', kind: 'money' },
    { key: 'months', label: 'Number of monthly payments', kind: 'number' },
    { key: 'monthlyAmount', label: 'Monthly payment (₦)', kind: 'money' },
    { key: 'includesInstallation', label: 'Installation included', kind: 'bool' },
  ],
  PAYG: [
    { key: 'systemDescription', label: 'System', kind: 'text', hint: 'e.g. 1kVA inverter, 1.2kWh lithium battery, 2 × 400W panels' },
    { key: 'cashPrice', label: 'Cash price (₦)', kind: 'money' },
    { key: 'depositAmount', label: 'Deposit (₦)', kind: 'money' },
    { key: 'period', label: 'Payment frequency', kind: 'select', options: [['DAILY', 'Daily'], ['WEEKLY', 'Weekly'], ['MONTHLY', 'Monthly']] },
    { key: 'periodAmount', label: 'Amount per period (₦)', kind: 'money' },
    { key: 'termPeriods', label: 'Periods until ownership', kind: 'number', hint: 'e.g. 52 weekly payments' },
    { key: 'depositCoversPeriods', label: 'Periods included with deposit', kind: 'number' },
    { key: 'minTopUpPeriods', label: 'Minimum top-up (periods)', kind: 'number' },
    { key: 'lockoutWhenUnpaid', label: 'System locks when credit runs out (must be disclosed)', kind: 'bool' },
  ],
  METERED: [
    { key: 'pricingModel', label: 'Pricing model', kind: 'select', options: [['PER_KWH', 'Pay per kWh used'], ['FIXED_MONTHLY', 'Fixed monthly subscription']] },
    { key: 'tariffPerKwh', label: 'Tariff per kWh (₦)', kind: 'money', optional: true },
    { key: 'fixedMonthlyFee', label: 'Monthly fee (₦) — subscription, or service fee on top of kWh', kind: 'money', optional: true },
    { key: 'minimumMonthlyCharge', label: 'Minimum charge per bill (₦)', kind: 'money', optional: true },
    { key: 'installationFee', label: 'Setup / installation fee (₦)', kind: 'money' },
    { key: 'systemSizeKw', label: 'System size (kW)', kind: 'number' },
    { key: 'contractMonths', label: 'Contract length (months)', kind: 'number' },
    { key: 'maintenanceIncluded', label: 'Maintenance included', kind: 'bool' },
    { key: 'buyoutOption', label: 'Buy-out option', kind: 'text', optional: true },
  ],
  TRADE_IN: [
    { key: 'accepts', label: 'We accept', kind: 'multi', options: [['TUBULAR_BATTERY', 'Tubular batteries'], ['LITHIUM_BATTERY', 'Lithium batteries'], ['INVERTER', 'Inverters'], ['PANELS', 'Panels'], ['GENERATOR', 'Generators']] },
    { key: 'creditDescription', label: 'Credit offered', kind: 'text', hint: 'e.g. ₦40,000 per working 220Ah tubular battery towards lithium' },
    { key: 'maxCredit', label: 'Maximum credit (₦)', kind: 'money', optional: true },
    { key: 'conditions', label: 'Conditions', kind: 'text', optional: true, long: true },
  ],
  GROUP_BUY: [
    { key: 'area', label: 'Estate / community', kind: 'text' },
    { key: 'minParticipants', label: 'Households needed', kind: 'number' },
    { key: 'discountPercent', label: 'Group discount (%)', kind: 'percent' },
  ],
  WARRANTY: [
    { key: 'coverage', label: 'What’s covered', kind: 'text', long: true },
    { key: 'years', label: 'Length (years)', kind: 'number' },
    { key: 'includedWithPurchase', label: 'Included free with purchase', kind: 'bool' },
    { key: 'price', label: 'Price if bought separately (₦)', kind: 'money', optional: true },
  ],
  DIASPORA: [
    { key: 'details', label: 'How it works', kind: 'text', long: true, hint: 'e.g. Pay by card from the UK/US; we install for your family and send photos on completion.' },
    { key: 'installationIncluded', label: 'Installation included', kind: 'bool' },
  ],
};

const DEFAULTS: Record<DealTypeName, Record<string, unknown>> = {
  DISCOUNT: { kind: 'PERCENT', value: 10, appliesTo: 'ALL_PRODUCTS' },
  BUNDLE: { bundlePrice: 0, includesInstallation: true, includesDelivery: true },
  FREE_EXTRA: { extra: 'INSTALLATION', details: '' },
  INSTALLMENT: { cashPrice: 0, depositAmount: 0, months: 6, monthlyAmount: 0, includesInstallation: true },
  PAYG: { systemDescription: '', cashPrice: 0, depositAmount: 0, period: 'WEEKLY', periodAmount: 0, termPeriods: 52, depositCoversPeriods: 1, minTopUpPeriods: 1, lockoutWhenUnpaid: true },
  METERED: { pricingModel: 'PER_KWH', tariffPerKwh: 0, installationFee: 0, systemSizeKw: 5, contractMonths: 24, maintenanceIncluded: true },
  TRADE_IN: { accepts: ['TUBULAR_BATTERY'], creditDescription: '' },
  GROUP_BUY: { area: '', minParticipants: 10, discountPercent: 10 },
  WARRANTY: { coverage: '', years: 2, includedWithPurchase: false },
  DIASPORA: { details: '', statesCovered: [], installationIncluded: true },
};

export interface DealFormInitial {
  id?: string;
  type: DealTypeName;
  title: string;
  summary: string;
  description: string;
  images: string[];
  terms: Record<string, unknown>;
  items: Array<{ productId?: string; serviceId?: string; quantity: number }>;
  endsAt: string;
  maxRedemptions: string;
  licenceRef: string;
  status?: string;
  reviewNote?: string | null;
}

export function DealForm({ initial }: { initial?: DealFormInitial }) {
  const { ws } = useWorkspace();
  const { features } = useSiteConfig();
  const router = useRouter();
  const [type, setType] = useState<DealTypeName>(initial?.type ?? 'BUNDLE');
  const [v, setV] = useState<DealFormInitial>(
    initial ?? { type: 'BUNDLE', title: '', summary: '', description: '', images: [], terms: { ...DEFAULTS.BUNDLE }, items: [], endsAt: '', maxRedemptions: '', licenceRef: '' },
  );
  const [attested, setAttested] = useState(false);
  const [products, setProducts] = useState<ProductCardData[]>([]);
  const [services, setServices] = useState<ServiceData[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const regulated = REGULATED_DEAL_TYPES.includes(type);
  const types = DEAL_TYPES.filter((t) => features.financing || !REGULATED_DEAL_TYPES.includes(t) || t === initial?.type);

  useEffect(() => {
    api<ProductCardData[]>(`/organizations/${ws.organization.id}/products`).then((r) => setProducts(r.data)).catch(() => undefined);
    api<ServiceData[]>(`/organizations/${ws.organization.id}/services`).then((r) => setServices(r.data)).catch(() => undefined);
  }, [ws.organization.id]);

  const terms = { ...v.terms, type } as DealTerms;
  const financing = useMemo(() => {
    try {
      return financingSummary(terms);
    } catch {
      return null;
    }
  }, [terms]);
  const listTotal = v.items.reduce((s, i) => {
    const p = i.productId ? products.find((x) => x.id === i.productId)?.price : services.find((x) => x.id === i.serviceId)?.price;
    return s + (p ?? 0) * i.quantity;
  }, 0);

  const setTerm = (k: string, val: unknown) => setV((x) => ({ ...x, terms: { ...x.terms, [k]: val } }));
  const pickType = (t: DealTypeName) => {
    setType(t);
    setV((x) => ({ ...x, type: t, terms: { ...DEFAULTS[t] } }));
  };

  async function save(publish: boolean) {
    setBusy(true);
    setError(null);
    const cleanTerms = Object.fromEntries(Object.entries({ ...v.terms, type }).filter(([, val]: [string, unknown]) => val !== '' && val !== null && !(typeof val === 'number' && Number.isNaN(val))));
    const body = {
      title: v.title,
      summary: v.summary,
      ...(v.description ? { description: v.description } : {}),
      images: v.images,
      terms: cleanTerms,
      items: v.items,
      ...(v.endsAt ? { endsAt: new Date(v.endsAt).toISOString() } : {}),
      ...(v.maxRedemptions ? { maxRedemptions: Number(v.maxRedemptions) } : {}),
      ...(v.licenceRef ? { licenceRef: v.licenceRef } : {}),
      licenceAttested: attested,
      publish,
    };
    try {
      if (v.id) await api(`/organizations/${ws.organization.id}/deals/${v.id}`, { method: 'PUT', body });
      else await api(`/organizations/${ws.organization.id}/deals`, { method: 'POST', body });
      router.push(`/business/${ws.organization.id}/deals`);
    } catch (e) {
      setError(e instanceof ApiError ? (e.issues.map((i) => `${i.path.replace('terms.', '')}: ${i.message}`).join(' · ') || e.message) : 'Could not save deal');
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={busy} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        {!v.id && (
          <section className="card p-5 sm:p-6">
            <h2 className="font-bold text-white">What kind of deal?</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {types.map((t) => {
                const I = DEAL_ICON[t];
                return (
                  <button key={t} type="button" onClick={() => pickType(t)} className={cn('flex gap-3 rounded-2xl border p-3 text-left transition', type === t ? 'border-sun-400/60 bg-sun-400/10' : 'border-white/10 hover:border-white/20')}>
                    <I className={cn('mt-0.5 h-5 w-5 shrink-0', type === t ? 'text-sun-400' : 'text-ink-400')} />
                    <span>
                      <span className="block text-sm font-bold text-white">{DEAL_TYPE_META[t].label}{REGULATED_DEAL_TYPES.includes(t) && <span className="ml-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-ink-300">Reviewed</span>}</span>
                      <span className="block text-xs text-ink-400">{DEAL_TYPE_META[t].blurb}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="card space-y-4 p-5 sm:p-6">
          <label className="block"><span className="label">Title</span><input className="field" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} maxLength={120} placeholder="e.g. 3.5kVA complete home package" /></label>
          <label className="block"><span className="label">Short summary</span><input className="field" value={v.summary} onChange={(e) => setV({ ...v, summary: e.target.value })} maxLength={200} placeholder="One line customers see on the deal card" /></label>
          <label className="block"><span className="label">Full description (optional)</span><textarea className="field min-h-[110px]" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} maxLength={5000} /></label>
        </section>

        <section className="card p-5 sm:p-6">
          <h2 className="font-bold text-white">{DEAL_TYPE_META[type].label} terms</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {FIELDS[type].map((f) => <TermField key={f.key} f={f} value={v.terms[f.key]} onChange={(val) => setTerm(f.key, val)} />)}
          </div>
        </section>

        {(type === 'BUNDLE' || type === 'DISCOUNT' || type === 'FREE_EXTRA' || type === 'WARRANTY') && (
          <section className="card p-5 sm:p-6">
            <h2 className="font-bold text-white">{type === 'BUNDLE' ? 'Items in the package' : 'Items this applies to (optional)'}</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <select className="field" value="" onChange={(e) => e.target.value && setV({ ...v, items: [...v.items, { productId: e.target.value, quantity: 1 }] })}>
                <option value="">+ Add product…</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select className="field" value="" onChange={(e) => e.target.value && setV({ ...v, items: [...v.items, { serviceId: e.target.value, quantity: 1 }] })}>
                <option value="">+ Add service…</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </div>
            <ul className="mt-3 space-y-2">
              {v.items.map((i, idx) => {
                const name = i.productId ? products.find((p) => p.id === i.productId)?.name : services.find((s) => s.id === i.serviceId)?.title;
                return (
                  <li key={idx} className="flex items-center gap-2 rounded-xl bg-white/[0.03] p-2.5 text-sm">
                    <span className="flex-1 truncate text-ink-100">{name ?? 'Item'}</span>
                    <button type="button" className="btn btn-ghost px-2" onClick={() => setV({ ...v, items: v.items.map((x, j) => (j === idx ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x)) })} aria-label="Less"><Minus className="h-3.5 w-3.5" /></button>
                    <span className="w-6 text-center">{i.quantity}</span>
                    <button type="button" className="btn btn-ghost px-2" onClick={() => setV({ ...v, items: v.items.map((x, j) => (j === idx ? { ...x, quantity: x.quantity + 1 } : x)) })} aria-label="More"><Plus className="h-3.5 w-3.5" /></button>
                    <button type="button" className="btn btn-ghost px-2 text-xs" onClick={() => setV({ ...v, items: v.items.filter((_, j) => j !== idx) })}>Remove</button>
                  </li>
                );
              })}
            </ul>
            {type === 'BUNDLE' && listTotal > 0 && (
              <p className="mt-3 text-sm text-ink-300">Items bought separately: {formatNaira(listTotal)}{Number(v.terms.bundlePrice) > 0 ? ` · customer saves ${formatNaira(listTotal - Number(v.terms.bundlePrice))}` : ''}</p>
            )}
          </section>
        )}

        <section className="card p-5 sm:p-6">
          <MultiImageUpload value={v.images} onChange={(images) => setV({ ...v, images })} />
        </section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        {financing && (
          <section className="rounded-[var(--brand-radius)] border border-sun-400/30 bg-sun-400/[0.06] p-5 text-sm">
            <h3 className="flex items-center gap-2 font-bold text-white"><Info className="h-4 w-4 text-sun-400" /> Customers will see</h3>
            <p className="mt-2 text-ink-200">{formatNaira(financing.deposit)} deposit, then {formatNaira(financing.perPeriod)}/{PERIOD_LABEL[financing.period]} × {financing.periods}</p>
            <p className="mt-1 text-ink-200">Total {formatNaira(financing.totalPayable)} vs {formatNaira(financing.cashPrice)} cash</p>
            <p className={cn('mt-1 font-semibold', financing.markupPercent > 40 ? 'text-red-300' : 'text-sun-200')}>{financing.markupPercent}% more than cash ({formatNaira(financing.costOfFinancing)})</p>
          </section>
        )}

        <section className="card space-y-4 p-5">
          <label className="block"><span className="label">Offer ends (optional)</span><input type="date" className="field" value={v.endsAt} onChange={(e) => setV({ ...v, endsAt: e.target.value })} /></label>
          <label className="block"><span className="label">Limit (optional)</span><input type="number" min={1} className="field" placeholder="e.g. first 50 customers" value={v.maxRedemptions} onChange={(e) => setV({ ...v, maxRedemptions: e.target.value })} /></label>
        </section>

        {regulated && (
          <section className="card space-y-3 p-5 text-sm">
            <h3 className="flex items-center gap-2 font-bold text-white"><ShieldAlert className="h-4 w-4 text-sun-400" /> Regulated offer</h3>
            <p className="text-ink-300">{type === 'METERED' ? 'Selling electricity per kWh or by subscription' : 'Offering credit (pay over time)'} may require licensing in Nigeria. SOLARIS reviews these deals before they go live and collects payments on your behalf through Paystack.</p>
            <label className="block"><span className="label">Licence / registration reference</span><input className="field" value={v.licenceRef} onChange={(e) => setV({ ...v, licenceRef: e.target.value })} maxLength={120} /></label>
            <label className="flex items-start gap-2 text-xs text-ink-300">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-sun-400" checked={attested} onChange={(e) => setAttested(e.target.checked)} />
              I confirm my business holds the licences and registrations required to offer this, and that the terms shown to customers are complete and accurate.
            </label>
          </section>
        )}

        <section className="card space-y-2 p-5">
          {initial?.status === 'REJECTED' && initial.reviewNote && <p className="rounded-xl bg-red-500/10 p-3 text-xs text-red-200">Review note: {initial.reviewNote}</p>}
          {error && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
          <button type="button" className="btn btn-primary w-full" onClick={() => save(true)} disabled={!v.title || !v.summary || (regulated && (!attested || !v.licenceRef))}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {regulated ? 'Submit for review' : 'Publish deal'}
          </button>
          <button type="button" className="btn btn-ghost w-full" onClick={() => save(false)} disabled={!v.title || !v.summary}>Save draft</button>
          {!ws.publiclyVisible && <p className="text-xs text-ink-400">Deals appear publicly once your business is verified.</p>}
        </section>
      </aside>
    </fieldset>
  );
}

function TermField({ f, value, onChange }: { f: Field; value: unknown; onChange: (v: unknown) => void }) {
  if (f.kind === 'bool') {
    return (
      <label className="flex items-center gap-2 text-sm text-ink-200 sm:col-span-2">
        <input type="checkbox" className="h-4 w-4 accent-sun-400" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} /> {f.label}
      </label>
    );
  }
  if (f.kind === 'select') {
    return (
      <label className="block"><span className="label">{f.label}</span>
        <select className="field" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>{f.options.map(([o, l]) => <option key={o} value={o}>{l}</option>)}</select>
      </label>
    );
  }
  if (f.kind === 'multi') {
    const arr = Array.isArray(value) ? (value as string[]) : [];
    return (
      <div className="sm:col-span-2"><span className="label">{f.label}</span>
        <div className="flex flex-wrap gap-2">
          {f.options.map(([o, l]) => (
            <button key={o} type="button" onClick={() => onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o])} className={cn('rounded-full px-3 py-1.5 text-xs font-semibold', arr.includes(o) ? 'bg-volt-500/20 text-volt-200' : 'bg-white/[0.05] text-ink-400')}>{l}</button>
          ))}
        </div>
      </div>
    );
  }
  if (f.kind === 'text') {
    return (
      <label className={cn('block', (f.long || f.key === 'systemDescription' || f.key === 'details') && 'sm:col-span-2')}>
        <span className="label">{f.label}{f.optional ? ' (optional)' : ''}</span>
        {f.long ? <textarea className="field min-h-[80px]" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} /> : <input className="field" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />}
        {f.hint && <span className="mt-1 block text-xs text-ink-400">{f.hint}</span>}
      </label>
    );
  }
  return (
    <label className="block">
      <span className="label">{f.label}{f.optional ? ' (optional)' : ''}</span>
      <input className="field" type="number" min={0} step="any" value={value === undefined || value === null ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? (f.optional ? '' : 0) : e.target.valueAsNumber)} />
      {f.hint && <span className="mt-1 block text-xs text-ink-400">{f.hint}</span>}
    </label>
  );
}
