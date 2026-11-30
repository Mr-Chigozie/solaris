'use client';

import { PERIOD_LABEL } from '@solaris/validation';
import { AlertTriangle, ArrowLeft, BatteryCharging, CheckCircle2, CreditCard, Gauge, Loader2, Lock, MessageSquare, Plus, Power, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { FinanceTerm } from '@/features/deals/finance-glossary';
import { PLAN_STATUS_STYLE, type PlanCharge, type PlanDetail } from '@/features/deals/types';
import { OrgAvatar } from '@/features/marketplace/cards';
import { api, ApiError } from '@/lib/api';
import { cn, formatDate, formatNaira } from '@/lib/format';

export default function PlanPage() {
  return (
    <Suspense>
      <PlanView />
    </Suspense>
  );
}

function PlanView() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const [p, setP] = useState<PlanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const verified = useRef(false);

  const load = useCallback(() => {
    api<PlanDetail>(`/plans/${id}`).then((r) => setP(r.data)).catch((e) => setError(e instanceof ApiError ? e.message : 'Could not load plan'));
  }, [id]);

  useEffect(() => {
    const ref = params.get('reference');
    if (!ref || verified.current) return load();
    verified.current = true;
    setBusy('verify');
    api<{ paymentStatus: string }>(`/plans/${id}/verify-payment`, { method: 'POST', body: { reference: ref } })
      .then((r) => setNotice(r.data.paymentStatus === 'SUCCEEDED' ? 'Payment received — thank you!' : r.data.paymentStatus === 'FAILED' ? 'That payment didn’t go through. You can try again.' : 'Confirming your payment…'))
      .catch(() => setNotice('We could not confirm the payment yet. If you were charged it will update automatically.'))
      .finally(() => {
        setBusy(null);
        router.replace(`/plans/${id}`, { scroll: false });
        load();
      });
  }, [id, params, load, router]);

  async function act(key: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      if (done) setNotice(done);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setBusy(null);
    }
  }

  async function payCharge(charge: PlanCharge, useSavedCard: boolean) {
    if (useSavedCard) {
      return act(charge.id, async () => {
        const r = await api<{ paid: boolean; reason?: string }>(`/plans/${id}/charges/${charge.id}/pay`, { method: 'POST', body: { useSavedCard: true } });
        if (!r.data.paid) throw new ApiError(402, 'CARD_DECLINED', 'Your saved card was declined. Try paying another way.');
      }, 'Paid with your saved card.');
    }
    setBusy(charge.id);
    try {
      const r = await api<{ authorizationUrl: string }>(`/plans/${id}/charges/${charge.id}/pay`, { method: 'POST', body: {} });
      window.location.href = r.data.authorizationUrl;
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start payment');
      setBusy(null);
    }
  }

  if (error && !p) return <p className="mx-auto max-w-3xl rounded-2xl bg-red-500/10 p-4 text-sm text-red-200">{error}</p>;
  if (!p) return <div className="grid h-64 place-items-center"><Loader2 className="h-6 w-6 animate-spin text-ink-400" /></div>;

  const isCustomer = p.side === 'customer';
  const open = p.charges.filter((c) => c.status === 'DUE' || c.status === 'FAILED');
  const deposit = p.charges.find((c) => c.kind === 'DEPOSIT');
  const chatHref = p.conversationId ? `/messages?c=${p.conversationId}${isCustomer ? '' : `&inbox=${p.organization.id}`}` : null;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={isCustomer ? '/plans' : `/business/${p.organization.id}/plans`} className="inline-flex items-center gap-1.5 text-sm text-ink-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> Payment plans</Link>
        {chatHref && <Link href={chatHref} className="btn btn-ghost"><MessageSquare className="h-4 w-4" /> Chat</Link>}
      </div>

      <header className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3">
          <OrgAvatar org={p.organization} size={48} />
          <div>
            <p className="text-xs text-ink-400">{p.organization.name} · <span className="font-mono">{p.reference}</span></p>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">{p.terms.dealTitle}</h1>
            {!isCustomer && <p className="text-sm text-ink-400">Customer: {p.customer.firstName} {p.customer.lastName}</p>}
          </div>
        </div>
        <span className={cn('self-start rounded-full px-3 py-1.5 text-sm font-semibold sm:self-auto', PLAN_STATUS_STYLE[p.status].className)}>{PLAN_STATUS_STYLE[p.status].label}</span>
      </header>

      {notice && <p className="mt-5 rounded-2xl border border-volt-400/25 bg-volt-500/[0.08] p-4 text-sm text-volt-200">{notice}</p>}
      {error && <p className="mt-5 rounded-2xl bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}
      {busy === 'verify' && <p className="mt-5 flex items-center gap-2 text-sm text-ink-300"><Loader2 className="h-4 w-4 animate-spin" /> Confirming your payment…</p>}

      {p.status === 'OFFERED' && isCustomer && <OfferReview p={p} onAccepted={() => { setNotice('Plan accepted. Pay the deposit to get started.'); load(); }} />}
      {p.status === 'OFFERED' && !isCustomer && <p className="mt-6 rounded-2xl bg-white/[0.04] p-4 text-sm text-ink-300">Waiting for the customer to review and accept this plan.</p>}

      {p.status === 'AWAITING_DEPOSIT' && deposit && deposit.status !== 'PAID' && (
        <section className="card mt-6 flex flex-col gap-4 p-6 sm:flex-row sm:items-center">
          <div className="flex-1">
            <h2 className="font-bold text-white">{isCustomer ? `Pay your ${deposit.description.toLowerCase()} to activate` : 'Waiting for the deposit'}</h2>
            <p className="mt-1 text-sm text-ink-400">{formatNaira(deposit.amount)} · secured by Paystack. Your plan starts as soon as it’s paid.</p>
          </div>
          {isCustomer && (
            <button type="button" className="btn btn-primary py-3" disabled={busy !== null} onClick={() => payCharge(deposit, false)}>
              {busy === deposit.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />} Pay {formatNaira(deposit.amount)}
            </button>
          )}
        </section>
      )}

      {['ACTIVE', 'DEFAULTED', 'COMPLETED'].includes(p.status) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-6">
            {p.type === 'PAYG' && <PaygPanel p={p} busy={busy} onTopUp={(periods, saved) => act('topup', async () => {
              const r = await api<{ authorizationUrl?: string; paid?: boolean }>(`/plans/${id}/topup`, { method: 'POST', body: { periods, useSavedCard: saved } });
              if (r.data.authorizationUrl) window.location.href = r.data.authorizationUrl;
              else if (!r.data.paid) throw new ApiError(402, 'CARD_DECLINED', 'Your saved card was declined.');
            }, saved ? 'Topped up with your saved card.' : undefined)} />}
            {p.type === 'INSTALLMENT' && <InstalmentPanel p={p} />}
            {p.type === 'METERED' && <MeteredPanel p={p} busy={busy} onReading={(kwh, note) => act('reading', () => api(`/organizations/${p.organization.id}/plans/${id}/meter-readings`, { method: 'POST', body: { readingKwh: kwh, ...(note ? { note } : {}) } }), 'Reading recorded.')} />}

            <section className="card p-5 sm:p-6">
              <h2 className="font-bold text-white">{p.type === 'METERED' ? 'Bills' : 'Payments'}</h2>
              {p.charges.length === 0 && <p className="mt-3 text-sm text-ink-400">No payments yet.</p>}
              <ul className="mt-3 divide-y divide-white/[0.06]">
                {p.charges.filter((c) => c.status !== 'CANCELLED').map((c) => {
                  const overdue = (c.status === 'DUE' || c.status === 'FAILED') && new Date(c.dueAt) < new Date();
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink-100">{c.description}</p>
                        <p className={cn('text-xs', overdue ? 'text-red-300' : 'text-ink-400')}>
                          {c.status === 'PAID' ? `Paid ${formatDate(c.paidAt!)}` : `${overdue ? 'Overdue since' : 'Due'} ${formatDate(c.dueAt)}`}
                          {c.status === 'FAILED' && c.lastError ? ` · last attempt failed` : ''}
                        </p>
                      </div>
                      <span className="font-semibold text-white">{formatNaira(c.amount)}</span>
                      {c.status === 'PAID' ? (
                        <CheckCircle2 className="h-5 w-5 text-volt-400" />
                      ) : isCustomer && (c.status === 'DUE' || c.status === 'FAILED') ? (
                        <span className="flex gap-1.5">
                          {p.hasSavedCard && <button type="button" className="btn btn-secondary px-3 py-1.5 text-xs" disabled={busy !== null} onClick={() => payCharge(c, true)}>Saved card</button>}
                          <button type="button" className="btn btn-primary px-3 py-1.5 text-xs" disabled={busy !== null} onClick={() => payCharge(c, false)}>{busy === c.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Pay</button>
                        </span>
                      ) : (
                        <span className="text-xs text-ink-400">{c.status.toLowerCase()}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <aside className="space-y-4">
            <section className="card space-y-3 p-5 text-sm">
              <Row label="Paid so far" value={formatNaira(p.amountPaid)} />
              {p.totalPayable !== null && <Row label="Total payable" value={formatNaira(p.totalPayable)} />}
              {p.health.nextDueAt && <Row label="Next payment" value={`${formatNaira(p.health.nextDueAmount ?? 0)} · ${formatDate(p.health.nextDueAt)}`} />}
              {p.health.overdueCount > 0 && <p className="flex items-center gap-2 rounded-xl bg-red-500/10 p-2.5 text-xs text-red-200"><AlertTriangle className="h-4 w-4" /> {formatNaira(p.health.overdueAmount)} overdue</p>}
              {p.status === 'COMPLETED' && <p className="flex items-center gap-2 rounded-xl bg-volt-500/10 p-2.5 text-xs text-volt-200"><CheckCircle2 className="h-4 w-4" /> {p.type === 'METERED' ? 'Contract completed' : 'Fully paid — the system is yours'}</p>}
            </section>

            {isCustomer && p.type !== 'PAYG' && p.status !== 'COMPLETED' && (
              <section className="card p-5 text-sm">
                <h3 className="flex items-center gap-2 font-bold text-white"><CreditCard className="h-4 w-4" /> Automatic payments <FinanceTerm label="Automatic payments" /></h3>
                {p.autoCharge && p.hasSavedCard ? (
                  <p className="mt-2 text-ink-300">On — {p.cardBrand ?? 'card'} ending {p.cardLast4} is charged on each due date. We remind you {3} days before.</p>
                ) : p.autoCharge ? (
                  <p className="mt-2 text-ink-300">On — your next card payment will be saved for future charges.</p>
                ) : (
                  <p className="mt-2 text-ink-300">Off — you’ll pay each bill yourself. We’ll remind you before it’s due.</p>
                )}
                <button type="button" className="btn btn-secondary mt-3 w-full" disabled={busy !== null} onClick={() => act('auto', () => api(`/plans/${id}/auto-charge`, { method: 'PATCH', body: { autoCharge: !p.autoCharge } }), p.autoCharge ? 'Automatic payments turned off and card removed.' : 'Automatic payments turned on.')}>
                  {p.autoCharge ? 'Turn off & remove card' : 'Turn on automatic payments'}
                </button>
              </section>
            )}

            <section className="card space-y-2 p-5 text-xs text-ink-400">
              <p className="flex items-start gap-2"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Payments go through Paystack directly to {p.organization.name}. SOLARIS never stores your card number.</p>
              {p.deal.licenceRef && <p className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-volt-400" /> Provider licence: {p.deal.licenceRef}</p>}
              {p.acceptedAt && <p>Accepted {formatDate(p.acceptedAt)}{p.activatedAt ? ` · active since ${formatDate(p.activatedAt)}` : ''}</p>}
            </section>
          </aside>
        </div>
      )}

      {p.status === 'CANCELLED' && <p className="mt-6 rounded-2xl bg-white/[0.04] p-4 text-sm text-ink-300">This plan was cancelled.</p>}
      {open.length > 0 && p.status === 'DEFAULTED' && isCustomer && (
        <p className="mt-6 rounded-2xl border border-red-400/25 bg-red-500/10 p-4 text-sm text-red-200">
          A payment on this plan is more than 30 days overdue. Pay now or message {p.organization.name} to agree a way forward.
        </p>
      )}
    </div>
  );
}

function OfferReview({ p, onAccepted }: { p: PlanDetail; onAccepted: () => void }) {
  const [ack, setAck] = useState(false);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = p.terms;
  const d = p.disclosure;

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await api(`/plans/${p.id}/accept`, { method: 'POST', body: { acknowledgeTerms: true, autoCharge: auto } });
      onAccepted();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not accept');
      setBusy(false);
    }
  }
  async function decline() {
    const reason = window.prompt('Optional: tell the provider why');
    if (reason === null) return;
    await api(`/plans/${p.id}/decline`, { method: 'POST', body: reason ? { reason } : {} }).catch(() => undefined);
    onAccepted();
  }

  return (
    <section className="card mt-6 p-6">
      <h2 className="text-lg font-bold text-white">Review your plan</h2>
      {d && (
        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          <Box label="Deposit" value={formatNaira(d.deposit)} />
          <Box label={`Per ${PERIOD_LABEL[d.period]}`} value={formatNaira(d.perPeriod)} />
          <Box label={`Number of ${PERIOD_LABEL[d.period]}s`} value={String(d.periods)} />
          <Box label="Total payable" value={formatNaira(d.totalPayable)} strong />
        </div>
      )}
      {d && <p className="mt-3 text-sm text-ink-300">Cash price <FinanceTerm label="Cash price" /> {formatNaira(d.cashPrice)}. Paying over time costs <strong className="text-white">{formatNaira(d.costOfFinancing)} more ({d.markupPercent}%)</strong> <FinanceTerm label="Cost of financing" /></p>}
      {t.type === 'METERED' && (
        <ul className="mt-4 space-y-1.5 text-sm text-ink-300">
          <li>• {t.pricingModel === 'PER_KWH' ? `${formatNaira(t.tariffPerKwh ?? 0)} per kWh used, billed after each meter reading` : `${formatNaira(t.fixedMonthlyFee ?? 0)} every month`}</li>
          {t.minimumMonthlyCharge ? <li>• Minimum charge {formatNaira(t.minimumMonthlyCharge)} per bill</li> : null}
          {t.pricingModel === 'PER_KWH' && t.fixedMonthlyFee ? <li>• Service fee {formatNaira(t.fixedMonthlyFee)} per bill</li> : null}
          <li>• Setup fee {formatNaira(t.installationFee)} · {t.contractMonths}-month contract · the provider owns and maintains the system</li>
        </ul>
      )}
      {t.type === 'PAYG' && t.lockoutWhenUnpaid && (
        <p className="mt-3 flex gap-2 rounded-xl bg-sun-400/10 p-3 text-sm text-sun-100"><Power className="mt-0.5 h-4 w-4 shrink-0" /> The system can be switched off remotely when your credit runs out, and turns back on when you top up.</p>
      )}

      <label className="mt-5 flex items-start gap-3 text-sm text-ink-200">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-sun-400" checked={ack} onChange={(e) => setAck(e.target.checked)} />
        <span>I have read the terms above, including the total amount payable and the payment schedule, and agree to this plan with {p.organization.name}.</span>
      </label>
      {t.type !== 'PAYG' && (
        <label className="mt-3 flex items-start gap-3 text-sm text-ink-300">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-sun-400" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          <span>Optional: save the card I pay my deposit with and charge it automatically on each due date. I can turn this off at any time.</span>
        </label>
      )}
      {error && <p className="mt-3 rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={!ack || busy} onClick={accept}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Accept plan</button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={decline}>Decline</button>
      </div>
    </section>
  );
}

function PaygPanel({ p, busy, onTopUp }: { p: PlanDetail; busy: string | null; onTopUp: (periods: number, saved: boolean) => void }) {
  const terms = p.terms.type === 'PAYG' ? p.terms : null;
  const min = terms?.minTopUpPeriods ?? 1;
  const remaining = (p.termPeriods ?? 0) - p.periodsPaid;
  const [n, setN] = useState(Math.min(Math.max(min, p.period === 'DAILY' ? 7 : p.period === 'WEEKLY' ? 4 : 1), Math.max(remaining, 1)));
  const unit = p.period ? PERIOD_LABEL[p.period] : 'period';
  const active = p.health.creditActive;
  return (
    <section className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-4">
        <span className={cn('grid h-14 w-14 place-items-center rounded-2xl', active ? 'bg-volt-500/15 text-volt-300' : 'bg-red-500/15 text-red-300')}><BatteryCharging className="h-7 w-7" /></span>
        <div className="flex-1">
          <p className={cn('text-lg font-bold', active ? 'text-volt-200' : 'text-red-200')}>{p.status === 'COMPLETED' ? 'Paid off — you own it' : active ? 'Credit active' : 'Out of credit'}</p>
          {p.paidThrough && p.status !== 'COMPLETED' && <p className="flex flex-wrap items-center gap-1 text-sm text-ink-400">Paid through <FinanceTerm label="Paid through" /> {new Date(p.paidThrough).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
        </div>
      </div>
      <div className="mt-5">
        <div className="flex justify-between text-xs text-ink-400"><span className="flex items-center gap-1">Ownership progress <FinanceTerm label="Ownership progress" /></span><span>{p.periodsPaid} / {p.termPeriods} {unit}s</span></div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-gradient-to-r from-sun-400 to-volt-400" style={{ width: `${Math.round((p.health.ownershipProgress ?? 0) * 100)}%` }} /></div>
      </div>
      {p.side === 'customer' && p.status === 'ACTIVE' && remaining > 0 && (
        <div className="mt-6 rounded-2xl bg-white/[0.03] p-4">
          <p className="text-sm font-semibold text-white">Top up</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-secondary px-3" onClick={() => setN((x) => Math.max(min, x - 1))} aria-label="Fewer">−</button>
            <span className="min-w-[110px] text-center text-sm text-ink-100">{n} {unit}{n > 1 ? 's' : ''}</span>
            <button type="button" className="btn btn-secondary px-3" onClick={() => setN((x) => Math.min(remaining, x + 1))} aria-label="More"><Plus className="h-4 w-4" /></button>
            <span className="ml-auto text-lg font-extrabold text-sun-300">{formatNaira((p.periodAmount ?? 0) * n)}</span>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => onTopUp(n, false)}>{busy === 'topup' && <Loader2 className="h-4 w-4 animate-spin" />} Pay {formatNaira((p.periodAmount ?? 0) * n)}</button>
            {p.hasSavedCard && <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => onTopUp(n, true)}>Use saved card</button>}
          </div>
          <p className="mt-2 text-xs text-ink-400">Minimum {min} {unit}{min > 1 ? 's' : ''}. {remaining} {unit}s left until you own it.</p>
        </div>
      )}
    </section>
  );
}

function InstalmentPanel({ p }: { p: PlanDetail }) {
  const paid = p.charges.filter((c) => c.kind === 'INSTALLMENT' && c.status === 'PAID').length;
  const progress = p.totalPayable ? Math.min(1, p.amountPaid / p.totalPayable) : 0;
  return (
    <section className="card p-5 sm:p-6">
      <div className="flex justify-between text-sm"><span className="text-ink-300">{paid} of {p.termPeriods} instalments paid</span><span className="font-semibold text-white">{Math.round(progress * 100)}%</span></div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full bg-gradient-to-r from-sun-400 to-volt-400" style={{ width: `${progress * 100}%` }} /></div>
      <p className="mt-3 text-xs text-ink-400">{formatNaira(p.periodAmount ?? 0)} per month · total {formatNaira(p.totalPayable ?? 0)}</p>
    </section>
  );
}

function MeteredPanel({ p, busy, onReading }: { p: PlanDetail; busy: string | null; onReading: (kwh: number, note?: string) => void }) {
  const [kwh, setKwh] = useState('');
  const [note, setNote] = useState('');
  return (
    <section className="card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sky-500/15 text-sky-200"><Gauge className="h-6 w-6" /></span>
        <div>
          <p className="font-bold text-white">{p.tariffPerKwh !== null ? `${formatNaira(p.tariffPerKwh)} per kWh` : `${formatNaira(p.fixedMonthlyFee ?? 0)} per month`}</p>
          <p className="text-xs text-ink-400">{p.lastMeterKwh !== null ? `Last reading ${p.lastMeterKwh.toLocaleString('en-NG')} kWh on ${formatDate(p.lastMeterAt!)}` : 'No meter reading yet'}</p>
        </div>
      </div>
      {p.readings.length > 0 && (
        <ul className="mt-4 space-y-1.5 text-xs text-ink-400">
          {p.readings.slice(0, 6).map((r) => (
            <li key={r.id} className="flex justify-between"><span>{formatDate(r.readingAt)} · {r.readingKwh.toLocaleString('en-NG')} kWh</span><span>{r.consumedKwh ? `+${r.consumedKwh.toLocaleString('en-NG')} kWh` : 'baseline'}</span></li>
          ))}
        </ul>
      )}
      {p.side === 'business' && p.canManage && p.status !== 'COMPLETED' && p.tariffPerKwh !== null && (
        <div className="mt-5 rounded-2xl bg-white/[0.03] p-4">
          <p className="text-sm font-semibold text-white">Record a meter reading</p>
          <p className="text-xs text-ink-400">{p.lastMeterKwh === null ? 'The first reading is the baseline at installation — no bill is created.' : 'A bill is created for the kWh used since the last reading.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input className="field w-40" type="number" min={p.lastMeterKwh ?? 0} step="any" placeholder="Meter kWh" value={kwh} onChange={(e) => setKwh(e.target.value)} />
            <input className="field min-w-0 flex-1" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
            <button type="button" className="btn btn-primary" disabled={busy !== null || kwh === ''} onClick={() => { onReading(Number(kwh), note || undefined); setKwh(''); setNote(''); }}>{busy === 'reading' && <Loader2 className="h-4 w-4 animate-spin" />} Submit</button>
          </div>
        </div>
      )}
    </section>
  );
}

function Box({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-white/[0.04] p-3">
      <p className="flex items-center gap-1.5 text-xs text-ink-400">{label} <FinanceTerm label={label} /></p>
      <p className={cn('mt-0.5 font-bold', strong ? 'text-lg text-sun-300' : 'text-white')}>{value}</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3"><span className="flex items-center gap-1.5 text-ink-400">{label} <FinanceTerm label={label} /></span><span className="text-right font-semibold text-white">{value}</span></div>;
}
