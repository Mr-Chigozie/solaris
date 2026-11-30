import { DEAL_TYPE_META, PERIOD_LABEL, type DealTerms } from '@solaris/validation';
import { AlertTriangle, ArrowLeft, CheckCircle2, Info, MapPin, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DealActions } from '@/features/deals/deal-actions';
import { FinanceTerm } from '@/features/deals/finance-glossary';
import { DEAL_ICON, DEAL_TONE, DealTypeBadge } from '@/features/deals/deal-card';
import type { DealDetail, Financing } from '@/features/deals/types';
import { OrgAvatar, VerifiedBadge } from '@/features/marketplace/cards';
import { cn, formatDate, formatNaira } from '@/lib/format';
import { getSiteConfig } from '@/lib/site-config';
import { serverGet } from '@/lib/server-api';

type Params = { params: Promise<{ id: string }> };
const load = (id: string) => serverGet<DealDetail>(`/deals/${encodeURIComponent(id)}`, 20);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const d = await load((await params).id);
  return d ? { title: d.title, description: d.summary } : { title: 'Deal not found' };
}

export default async function DealPage({ params }: Params) {
  if (!(await getSiteConfig()).features.deals) notFound();
  const d = await load((await params).id);
  if (!d) notFound();
  const Icon = DEAL_ICON[d.type];
  const soldOut = d.maxRedemptions !== null && d.redemptions >= d.maxRedemptions;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12">
      <Link href={`/deals?type=${d.type}`} className="inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> {DEAL_TYPE_META[d.type].label} deals</Link>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <div className="min-w-0 space-y-6">
          <div className={cn('relative grid h-56 place-items-center overflow-hidden rounded-[var(--brand-radius)] bg-gradient-to-br sm:h-72', DEAL_TONE[d.type])}>
            {d.images[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.images[0]} alt="" className="absolute inset-0 h-full w-full object-cover" />
            ) : <Icon className="h-20 w-20 opacity-80" />}
            <DealTypeBadge type={d.type} className="absolute left-4 top-4" />
          </div>

          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">{d.title}</h1>
            <p className="mt-2 text-lg text-ink-300">{d.summary}</p>
          </div>

          {d.financing && <Disclosure f={d.financing} terms={d.terms} />}

          <section className="card p-5 sm:p-6">
            <h2 className="font-bold text-white">Terms</h2>
            <dl className="mt-3 divide-y divide-white/[0.06] text-sm">
              {termRows(d.terms).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2.5">
                  <dt className="flex items-center gap-1.5 text-ink-400">{k} <FinanceTerm label={k} /></dt>
                  <dd className="text-right font-medium text-ink-100">{v}</dd>
                </div>
              ))}
              {d.endsAt && <div className="flex justify-between gap-4 py-2.5"><dt className="text-ink-400">Offer ends</dt><dd className="text-right font-medium text-ink-100">{formatDate(d.endsAt)}</dd></div>}
              {d.maxRedemptions !== null && <div className="flex justify-between gap-4 py-2.5"><dt className="text-ink-400">Availability</dt><dd className="text-right font-medium text-ink-100">{Math.max(0, d.maxRedemptions - d.redemptions)} of {d.maxRedemptions} left</dd></div>}
            </dl>
          </section>

          {d.items.length > 0 && (
            <section className="card p-5 sm:p-6">
              <h2 className="font-bold text-white">{d.type === 'BUNDLE' ? 'What’s in the package' : 'Applies to'}</h2>
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {d.items.map((i, idx) => (
                  <li key={idx} className="flex items-center gap-3 py-3 text-sm">
                    {i.snapshot.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={i.snapshot.image} alt="" className="h-10 w-10 rounded-lg object-cover" />
                    ) : <span className="grid h-10 w-10 place-items-center rounded-lg bg-white/[0.05] text-xs text-ink-400">×{i.quantity}</span>}
                    <span className="flex-1 text-ink-100">{i.quantity > 1 ? `${i.quantity} × ` : ''}{i.product?.slug ? <Link href={`/marketplace/${d.organization.slug}/${i.product.slug}`} className="hover:text-sun-200">{i.snapshot.name}</Link> : i.snapshot.name}</span>
                    {i.snapshot.price !== null && <span className="text-ink-400 line-through decoration-ink-600">{formatNaira(i.snapshot.price * i.quantity)}</span>}
                  </li>
                ))}
              </ul>
              {d.highlights?.saving ? <p className="mt-3 text-sm font-semibold text-volt-300">You save {formatNaira(d.highlights.saving)} vs buying separately</p> : null}
            </section>
          )}

          {d.description && (
            <section>
              <h2 className="font-bold text-white">About this offer</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-ink-300">{d.description}</p>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="card p-6">
            {d.highlights && (
              <div className="mb-5">
                <p className="text-3xl font-extrabold text-sun-300">{d.highlights.headline}</p>
                {d.highlights.sub && <p className="mt-1 text-sm text-ink-300">{d.highlights.sub}</p>}
              </div>
            )}
            {d.type === 'GROUP_BUY' && d.terms.type === 'GROUP_BUY' && (
              <div className="mb-5">
                <div className="flex justify-between text-sm"><span className="text-ink-300">{d.participants ?? 0} joined</span><span className="font-semibold text-white">Target {d.terms.minParticipants}</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-volt-400" style={{ width: `${Math.min(100, ((d.participants ?? 0) / d.terms.minParticipants) * 100)}%` }} /></div>
              </div>
            )}
            <DealActions deal={{ id: d.id, type: d.type, title: d.title, organization: { id: d.organization.id, name: d.organization.name } }} soldOut={soldOut} />
          </div>

          <Link href={`/store/${d.organization.slug}`} className="card flex items-center gap-3 p-4 hover:border-white/15">
            <OrgAvatar org={d.organization} size={44} />
            <div className="min-w-0">
              <div className="flex items-center gap-2"><span className="truncate font-bold text-white">{d.organization.name}</span><VerifiedBadge org={d.organization} /></div>
              <p className="flex items-center gap-1 text-xs text-ink-400"><MapPin className="h-3 w-3" /> {[d.organization.city, d.organization.state].filter(Boolean).join(', ') || 'Nigeria'}</p>
            </div>
          </Link>
          {d.licenceRef && (
            <p className="flex items-start gap-2 px-1 text-xs text-ink-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-volt-400" /> Provider licence/registration: {d.licenceRef}. Reviewed by SOLARIS before listing. Always read the full terms before accepting a plan.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

function Disclosure({ f, terms }: { f: Financing; terms: DealTerms }) {
  return (
    <section className="rounded-[var(--brand-radius)] border border-sun-400/30 bg-sun-400/[0.06] p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-bold text-white"><Info className="h-5 w-5 text-sun-400" /> What you’ll pay in total</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Deposit" value={formatNaira(f.deposit)} />
        <Stat label={`Then per ${PERIOD_LABEL[f.period]}`} value={`${formatNaira(f.perPeriod)} × ${f.periods}`} />
        <Stat label="Total payable" value={formatNaira(f.totalPayable)} strong />
      </div>
      <p className="mt-4 text-sm text-ink-300">
        Cash price <FinanceTerm label="Cash price" /> {formatNaira(f.cashPrice)}. Paying over time costs <strong className="text-white">{formatNaira(f.costOfFinancing)}</strong> more ({f.markupPercent}%) <FinanceTerm label="Cost of financing" />
      </p>
      {terms.type === 'PAYG' && (
        <ul className="mt-3 space-y-1.5 text-sm text-ink-300">
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-volt-400" /> You own the system after {terms.termPeriods} {PERIOD_LABEL[terms.period]}s of payments.</li>
          <li className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-volt-400" /> Top up as little as {terms.minTopUpPeriods} {PERIOD_LABEL[terms.period]}{terms.minTopUpPeriods > 1 ? 's' : ''} at a time.</li>
          {terms.lockoutWhenUnpaid && <li className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-sun-400" /> The system can be switched off remotely when your credit runs out, and back on when you top up.</li>}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-ink-950/40 p-3">
      <p className="flex items-center gap-1.5 text-xs text-ink-400">{label} <FinanceTerm label={label} /></p>
      <p className={cn('mt-0.5 font-bold', strong ? 'text-lg text-sun-300' : 'text-white')}>{value}</p>
    </div>
  );
}

function termRows(t: DealTerms): Array<[string, string]> {
  const yes = (b: boolean) => (b ? 'Yes' : 'No');
  switch (t.type) {
    case 'DISCOUNT':
      return [['Discount', t.kind === 'PERCENT' ? `${t.value}%` : formatNaira(t.value)], ['Applies to', { SELECTED: 'Selected items', ALL_PRODUCTS: 'All products', ALL_SERVICES: 'All services', EVERYTHING: 'Everything in store' }[t.appliesTo]], ...(t.minOrder ? [['Minimum order', formatNaira(t.minOrder)] as [string, string]] : []), ...(t.code ? [['Code', t.code] as [string, string]] : [])];
    case 'BUNDLE':
      return [['Package price', formatNaira(t.bundlePrice)], ['Installation included', yes(t.includesInstallation)], ['Delivery included', yes(t.includesDelivery)], ...(t.systemSizeKva ? [['System size', `${t.systemSizeKva} kVA`] as [string, string]] : [])];
    case 'FREE_EXTRA':
      return [['Free extra', t.extra.replace('_', ' ').toLowerCase()], ['Details', t.details], ...(t.minOrder ? [['Minimum order', formatNaira(t.minOrder)] as [string, string]] : [])];
    case 'INSTALLMENT':
      return [['Cash price', formatNaira(t.cashPrice)], ['Deposit', formatNaira(t.depositAmount)], ['Monthly payment', formatNaira(t.monthlyAmount)], ['Number of months', String(t.months)], ['Installation included', yes(t.includesInstallation)]];
    case 'PAYG':
      return [['System', t.systemDescription], ['Cash price', formatNaira(t.cashPrice)], ['Deposit', formatNaira(t.depositAmount)], [`Payment per ${PERIOD_LABEL[t.period]}`, formatNaira(t.periodAmount)], ['Own it after', `${t.termPeriods} ${PERIOD_LABEL[t.period]}s`], ...(t.depositCoversPeriods ? [['Deposit includes', `${t.depositCoversPeriods} ${PERIOD_LABEL[t.period]}(s) of use`] as [string, string]] : []), ['Remote lock if unpaid', yes(t.lockoutWhenUnpaid)]];
    case 'METERED':
      return [
        ['Pricing', t.pricingModel === 'PER_KWH' ? `${formatNaira(t.tariffPerKwh ?? 0)} per kWh` : `${formatNaira(t.fixedMonthlyFee ?? 0)} per month`],
        ...(t.pricingModel === 'PER_KWH' && t.fixedMonthlyFee ? [['Monthly service fee', formatNaira(t.fixedMonthlyFee)] as [string, string]] : []),
        ...(t.minimumMonthlyCharge ? [['Minimum monthly charge', formatNaira(t.minimumMonthlyCharge)] as [string, string]] : []),
        ['Setup / installation fee', t.installationFee ? formatNaira(t.installationFee) : 'None'],
        ['System size', `${t.systemSizeKw} kW`],
        ['Contract length', `${t.contractMonths} months`],
        ['Maintenance included', yes(t.maintenanceIncluded)],
        ['Who owns the system', 'The provider'],
        ...(t.buyoutOption ? [['Buy-out option', t.buyoutOption] as [string, string]] : []),
      ];
    case 'TRADE_IN':
      return [['We accept', t.accepts.map((a) => a.replace('_', ' ').toLowerCase()).join(', ')], ['Credit', t.creditDescription], ...(t.maxCredit ? [['Maximum credit', formatNaira(t.maxCredit)] as [string, string]] : []), ...(t.conditions ? [['Conditions', t.conditions] as [string, string]] : [])];
    case 'GROUP_BUY':
      return [['Group discount', `${t.discountPercent}%`], ['Area', t.area], ['People needed', String(t.minParticipants)]];
    case 'WARRANTY':
      return [['Coverage', t.coverage], ['Length', `${t.years} years`], ['Price', t.includedWithPurchase ? 'Included with purchase' : t.price ? formatNaira(t.price) : 'On request']];
    case 'DIASPORA':
      return [['How it works', t.details], ['States covered', t.statesCovered.length ? t.statesCovered.join(', ') : 'Where the provider serves'], ['Installation included', yes(t.installationIncluded)]];
  }
}
