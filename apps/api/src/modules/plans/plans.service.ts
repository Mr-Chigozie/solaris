import { createHash } from 'node:crypto';
import { financingSummary, PERIOD_LABEL, type DealTerms } from '@solaris/validation';
import { env } from '../../config/env';
import type { Prisma } from '../../generated/prisma/client';
import type { BillingPeriod, PlanChargeKind } from '../../generated/prisma/enums';
import { decrypt, encrypt } from '../../lib/crypto';
import { logger } from '../../lib/logger';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../shared/errors';
import { fromKobo, postThreadMessage, reference, toKobo } from '../commerce/commerce.service';
import { paymentProvider, requireProvider, type VerifiedCharge } from '../payments/provider';
import { getSetting } from '../settings/settings.service';

type Tx = Prisma.TransactionClient;

const fmt = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const DAY = 86_400_000;

export const REMIND_DAYS_BEFORE = 3;
export const MAX_AUTO_ATTEMPTS = 3;
export const DEFAULT_AFTER_DAYS = 30;
export const METER_BILL_DUE_DAYS = 7;

/* ───────────────────────────── period maths */

export function addPeriods(from: Date, period: BillingPeriod, n: number): Date {
  const d = new Date(from);
  if (period === 'DAILY') d.setUTCDate(d.getUTCDate() + n);
  else if (period === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7 * n);
  else d.setUTCMonth(d.getUTCMonth() + n);
  return d;
}

/** Canonical JSON (recursively sorted keys) — Postgres jsonb does not preserve key order. */
function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canonical((v as Record<string, unknown>)[k])]));
  return v;
}

export const termsHash = (terms: unknown) => createHash('sha256').update(JSON.stringify(canonical(terms))).digest('hex');

/* ───────────────────────────── plan creation (vendor approves an application) */

/** Snapshot a deal's terms into a plan offer. Nothing is charged until the customer accepts. */
export async function createPlanOffer(
  tx: Tx,
  args: { deal: { id: string; type: string; title: string; terms: unknown; organizationId: string }; applicationId: string; customerId: string; conversationId: string | null; actorId: string },
) {
  const terms = args.deal.terms as DealTerms;
  const { commissionRate } = await getSetting('commerce');
  const snapshot = { ...terms, dealTitle: args.deal.title, commissionRate };
  const base = {
    reference: reference('PAY').replace('PAY-', 'PP-'),
    dealId: args.deal.id,
    applicationId: args.applicationId,
    customerId: args.customerId,
    organizationId: args.deal.organizationId,
    conversationId: args.conversationId,
    terms: snapshot as object,
    termsHash: termsHash(snapshot),
  };

  let data: Prisma.PaymentPlanUncheckedCreateInput;
  if (terms.type === 'INSTALLMENT') {
    const f = financingSummary(terms)!;
    data = { ...base, type: 'INSTALLMENT', cashPrice: terms.cashPrice, depositAmount: terms.depositAmount, totalPayable: f.totalPayable, period: 'MONTHLY', periodAmount: terms.monthlyAmount, termPeriods: terms.months };
  } else if (terms.type === 'PAYG') {
    const f = financingSummary(terms)!;
    data = { ...base, type: 'PAYG', cashPrice: terms.cashPrice, depositAmount: terms.depositAmount, totalPayable: f.totalPayable, period: terms.period, periodAmount: terms.periodAmount, termPeriods: terms.termPeriods };
  } else if (terms.type === 'METERED') {
    data = {
      ...base,
      type: 'METERED',
      depositAmount: terms.installationFee,
      tariffPerKwh: terms.pricingModel === 'PER_KWH' ? terms.tariffPerKwh : null,
      fixedMonthlyFee: terms.fixedMonthlyFee ?? null,
      minimumMonthlyCharge: terms.minimumMonthlyCharge ?? null,
      contractMonths: terms.contractMonths,
      period: terms.pricingModel === 'FIXED_MONTHLY' ? 'MONTHLY' : null,
    };
  } else {
    throw AppError.badRequest('This deal type does not use payment plans');
  }
  return tx.paymentPlan.create({ data });
}

/* ───────────────────────────── acceptance */

export async function acceptPlan(planId: string, customerId: string, autoCharge: boolean, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.paymentPlan.findUnique({ where: { id: planId } });
    if (!plan || plan.customerId !== customerId) throw AppError.notFound('Plan not found');
    if (plan.status !== 'OFFERED') throw AppError.conflict(`This plan is ${plan.status.toLowerCase().replace('_', ' ')}.`);
    // Terms must be exactly what was offered.
    if (plan.termsHash !== termsHash(plan.terms)) throw AppError.conflict('Plan terms changed — please review again.');

    const depositKobo = toKobo(plan.depositAmount);
    const now = new Date();
    await tx.paymentPlan.update({ where: { id: plan.id }, data: { status: 'AWAITING_DEPOSIT', acceptedAt: now, acceptedIp: ip, autoCharge } });
    if (depositKobo > 0) {
      await tx.planCharge.create({
        data: { planId: plan.id, kind: 'DEPOSIT', sequence: 0, description: plan.type === 'METERED' ? 'Installation fee' : 'Deposit', amount: plan.depositAmount, dueAt: now },
      });
    } else {
      await activatePlan(tx, plan.id, now);
    }
    await postThreadMessage(tx, { conversationId: plan.conversationId, senderId: customerId, fromBusiness: false, kind: 'PLAN', refId: plan.id, body: `Accepted payment plan ${plan.reference}` });
    await tx.auditLog.create({ data: { actorId: customerId, action: 'plan.accepted', entityType: 'PaymentPlan', entityId: plan.id, metadata: { autoCharge, termsHash: plan.termsHash }, ip } });
    return tx.paymentPlan.findUniqueOrThrow({ where: { id: plan.id } });
  });
}

/** Deposit settled (or none required): go live and build the schedule. */
export async function activatePlan(tx: Tx, planId: string, now: Date) {
  const plan = await tx.paymentPlan.findUniqueOrThrow({ where: { id: planId } });
  const terms = plan.terms as unknown as DealTerms;
  const charges: Prisma.PlanChargeCreateManyInput[] = [];

  if (plan.type === 'INSTALLMENT' && plan.termPeriods && plan.periodAmount) {
    for (let i = 1; i <= plan.termPeriods; i++) {
      charges.push({ planId, kind: 'INSTALLMENT', sequence: i, description: `Instalment ${i} of ${plan.termPeriods}`, amount: plan.periodAmount, dueAt: addPeriods(now, 'MONTHLY', i) });
    }
  }
  let paidThrough: Date | null = null;
  if (plan.type === 'PAYG' && plan.period) {
    const covered = terms.type === 'PAYG' ? terms.depositCoversPeriods : 0;
    paidThrough = addPeriods(now, plan.period, covered);
  }
  if (plan.type === 'METERED' && plan.fixedMonthlyFee && terms.type === 'METERED' && terms.pricingModel === 'FIXED_MONTHLY' && plan.contractMonths) {
    for (let i = 1; i <= plan.contractMonths; i++) {
      charges.push({ planId, kind: 'SUBSCRIPTION', sequence: i, description: `Energy subscription — month ${i} of ${plan.contractMonths}`, amount: plan.fixedMonthlyFee, dueAt: addPeriods(now, 'MONTHLY', i), periodStart: addPeriods(now, 'MONTHLY', i - 1), periodEnd: addPeriods(now, 'MONTHLY', i) });
    }
  }
  if (charges.length) await tx.planCharge.createMany({ data: charges });
  await tx.paymentPlan.update({ where: { id: planId }, data: { status: 'ACTIVE', activatedAt: now, ...(paidThrough ? { paidThrough } : {}) } });
}

/* ───────────────────────────── charges */

export async function createPaygTopUp(planId: string, customerId: string, periods: number) {
  const plan = await prisma.paymentPlan.findUnique({ where: { id: planId } });
  if (!plan || plan.customerId !== customerId) throw AppError.notFound('Plan not found');
  if (plan.type !== 'PAYG' || plan.status !== 'ACTIVE' || !plan.period || !plan.periodAmount || !plan.termPeriods) throw AppError.conflict('Top-ups are only for active pay-as-you-go plans.');
  const terms = plan.terms as unknown as DealTerms;
  const min = terms.type === 'PAYG' ? terms.minTopUpPeriods : 1;
  const remaining = plan.termPeriods - plan.periodsPaid;
  if (periods < min) throw AppError.badRequest(`Minimum top-up is ${min} ${PERIOD_LABEL[plan.period]}${min > 1 ? 's' : ''}.`);
  const n = Math.min(periods, remaining);
  // Reuse an unpaid top-up rather than piling up duplicates.
  await prisma.planCharge.updateMany({ where: { planId, kind: 'PAYG_TOPUP', status: { in: ['DUE', 'FAILED'] } }, data: { status: 'CANCELLED' } });
  return prisma.planCharge.create({
    data: { planId, kind: 'PAYG_TOPUP', periods: n, description: `Top-up: ${n} ${PERIOD_LABEL[plan.period]}${n > 1 ? 's' : ''}`, amount: fromKobo(toKobo(plan.periodAmount) * n), dueAt: new Date() },
  });
}

async function chargeContext(chargeId: string) {
  const charge = await prisma.planCharge.findUnique({ where: { id: chargeId }, include: { plan: { include: { organization: { select: { paystackSubaccountCode: true } }, customer: { select: { email: true } } } } } });
  if (!charge) throw AppError.notFound('Charge not found');
  if (charge.status === 'PAID' || charge.status === 'CANCELLED' || charge.status === 'WAIVED') throw AppError.conflict('This payment is not due.');
  const sub = charge.plan.organization.paystackSubaccountCode;
  if (!sub) throw new AppError(409, 'SELLER_PAYOUTS_NOT_READY', 'This provider has not set up online payments yet.');
  const rate = Number((charge.plan.terms as { commissionRate?: number }).commissionRate ?? 0);
  const amountKobo = toKobo(charge.amount);
  return { charge, sub, amountKobo, platformFeeKobo: Math.round(amountKobo * rate), email: charge.plan.customer.email };
}

/** Customer-initiated payment via hosted checkout (card, transfer, USSD…). */
export async function startChargeCheckout(chargeId: string) {
  const ctx = await chargeContext(chargeId);
  const provider = requireProvider();
  const ref = reference('PAY');
  const { authorizationUrl } = await provider.initialize({
    email: ctx.email,
    amountKobo: ctx.amountKobo,
    reference: ref,
    callbackUrl: `${env.WEB_ORIGIN}/plans/${ctx.charge.planId}?reference=${ref}`,
    subaccountCode: ctx.sub,
    platformFeeKobo: ctx.platformFeeKobo,
    metadata: { planId: ctx.charge.planId, planChargeId: ctx.charge.id },
  });
  await prisma.payment.create({
    data: { planChargeId: ctx.charge.id, provider: provider.name, providerRef: ref, amount: ctx.charge.amount, authorizationUrl, subaccountCode: ctx.sub, platformFee: fromKobo(ctx.platformFeeKobo) },
  });
  return { authorizationUrl, reference: ref };
}

/** Charge the saved card (scheduler, or customer clicking "pay with saved card"). */
export async function chargeSavedCard(chargeId: string) {
  const ctx = await chargeContext(chargeId);
  if (!ctx.charge.plan.authorizationEnc) throw AppError.conflict('No saved card on this plan.');
  const provider = requireProvider();
  const ref = reference('PAY');
  await prisma.payment.create({
    data: { planChargeId: ctx.charge.id, provider: provider.name, providerRef: ref, amount: ctx.charge.amount, subaccountCode: ctx.sub, platformFee: fromKobo(ctx.platformFeeKobo) },
  });
  await prisma.planCharge.update({ where: { id: ctx.charge.id }, data: { attempts: { increment: 1 }, lastAttemptAt: new Date() } });
  let result: VerifiedCharge;
  try {
    result = await provider.chargeAuthorization({
      email: ctx.email,
      amountKobo: ctx.amountKobo,
      reference: ref,
      authorizationCode: decrypt(ctx.charge.plan.authorizationEnc),
      subaccountCode: ctx.sub,
      platformFeeKobo: ctx.platformFeeKobo,
      metadata: { planId: ctx.charge.planId, planChargeId: ctx.charge.id },
    });
  } catch (err) {
    await markChargeFailed(ctx.charge.id, ref, (err as Error).message);
    throw err;
  }
  if (result.status === 'success') return applyPlanCharge(result);
  await markChargeFailed(ctx.charge.id, ref, `Card charge ${result.status}`);
  return { applied: false, reason: result.status };
}

async function markChargeFailed(chargeId: string, ref: string, error: string) {
  await prisma.payment.updateMany({ where: { providerRef: ref, status: 'INITIATED' }, data: { status: 'FAILED' } });
  await prisma.planCharge.updateMany({ where: { id: chargeId, status: 'DUE' }, data: { status: 'FAILED', lastError: error.slice(0, 300) } });
}

/* ───────────────────────────── settlement (idempotent) */

export async function applyPlanCharge(charge: VerifiedCharge) {
  if (charge.status !== 'success') return { applied: false, reason: `status ${charge.status}` };
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { providerRef: charge.reference }, include: { planCharge: { include: { plan: true } } } });
    if (!payment?.planCharge) return { applied: false, reason: 'unknown reference' };
    if (payment.status === 'SUCCEEDED') return { applied: false, reason: 'already applied', planId: payment.planCharge.planId };
    const pc = payment.planCharge;
    const plan = pc.plan;

    if (charge.amountKobo !== toKobo(pc.amount) || charge.currency !== 'NGN') {
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', webhookData: charge.raw as object } });
      await tx.planCharge.update({ where: { id: pc.id }, data: { lastError: `Amount mismatch: expected ${toKobo(pc.amount)} kobo, got ${charge.amountKobo} ${charge.currency}` } });
      logger.error({ reference: charge.reference }, 'Plan payment amount mismatch');
      return { applied: false, reason: 'amount mismatch', planId: plan.id };
    }

    const paidAt = charge.paidAt ? new Date(charge.paidAt) : new Date();
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCEEDED', paidAt, channel: charge.channel, webhookData: charge.raw as object } });
    const { count } = await tx.planCharge.updateMany({ where: { id: pc.id, status: { in: ['DUE', 'FAILED'] } }, data: { status: 'PAID', paidAt, lastError: null } });
    if (count === 0) {
      // Charge was cancelled/waived meanwhile (e.g. a superseded top-up) — money received, flag for refund.
      logger.warn({ chargeId: pc.id, reference: charge.reference }, 'Payment for a charge that is no longer due — refund required');
      await tx.auditLog.create({ data: { action: 'plan.payment_needs_refund', entityType: 'PlanCharge', entityId: pc.id, metadata: { reference: charge.reference } } });
      return { applied: true, reason: 'charge not due — refund required', planId: plan.id };
    }

    const amountPaid = fromKobo(toKobo(plan.amountPaid) + toKobo(pc.amount));
    const update: Prisma.PaymentPlanUpdateInput = { amountPaid };

    // Save card for future automatic charges only with consent and a reusable authorization.
    if (plan.autoCharge && charge.authorization?.reusable && !plan.authorizationEnc) {
      Object.assign(update, {
        authorizationEnc: encrypt(charge.authorization.authorizationCode),
        cardLast4: charge.authorization.last4,
        cardBrand: charge.authorization.brand,
        cardExpiry: charge.authorization.expiry,
      });
    }
    await tx.paymentPlan.update({ where: { id: plan.id }, data: update });

    if (pc.kind === 'DEPOSIT' && plan.status === 'AWAITING_DEPOSIT') {
      await activatePlan(tx, plan.id, paidAt);
    } else if (pc.kind === 'PAYG_TOPUP' && plan.period && pc.periods) {
      const base = plan.paidThrough && plan.paidThrough > paidAt ? plan.paidThrough : paidAt;
      const periodsPaid = plan.periodsPaid + pc.periods;
      const done = plan.termPeriods !== null && periodsPaid >= plan.termPeriods;
      await tx.paymentPlan.update({
        where: { id: plan.id },
        data: { periodsPaid, paidThrough: addPeriods(base, plan.period, pc.periods), ...(done ? { status: 'COMPLETED', completedAt: paidAt } : {}) },
      });
    } else if (pc.kind === 'INSTALLMENT') {
      const outstanding = await tx.planCharge.count({ where: { planId: plan.id, kind: 'INSTALLMENT', status: { in: ['DUE', 'FAILED'] } } });
      if (outstanding === 0) await tx.paymentPlan.update({ where: { id: plan.id }, data: { status: 'COMPLETED', completedAt: paidAt } });
    }

    // Back in good standing after a default once nothing is overdue.
    if (plan.status === 'DEFAULTED') {
      const overdue = await tx.planCharge.count({ where: { planId: plan.id, status: { in: ['DUE', 'FAILED'] }, dueAt: { lt: paidAt } } });
      if (overdue === 0) await tx.paymentPlan.updateMany({ where: { id: plan.id, status: 'DEFAULTED' }, data: { status: 'ACTIVE', defaultedAt: null } });
    }

    await postThreadMessage(tx, { conversationId: plan.conversationId, senderId: plan.customerId, fromBusiness: false, kind: 'PLAN', refId: plan.id, body: `Payment received for ${plan.reference}: ${pc.description} · ${fmt(toKobo(pc.amount))}` });
    await tx.auditLog.create({ data: { actorId: plan.customerId, action: 'plan.payment', entityType: 'PaymentPlan', entityId: plan.id, metadata: { chargeId: pc.id, kind: pc.kind, amountKobo: charge.amountKobo } } });
    return { applied: true, planId: plan.id };
  });
}

/* ───────────────────────────── metering */

export async function recordMeterReading(planId: string, organizationId: string, actorId: string, input: { readingKwh: number; readingAt?: Date; note?: string; photoUrl?: string }) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.paymentPlan.findFirst({ where: { id: planId, organizationId } });
    if (!plan) throw AppError.notFound('Plan not found');
    if (plan.type !== 'METERED' || plan.status !== 'ACTIVE') throw AppError.conflict('Readings can only be recorded on active metered plans.');
    const at = input.readingAt ?? new Date();
    const last = plan.lastMeterKwh === null ? null : Number(plan.lastMeterKwh);
    if (last !== null && input.readingKwh < last) throw AppError.badRequest(`Reading can't be lower than the previous reading (${last} kWh).`);
    if (plan.lastMeterAt && at < plan.lastMeterAt) throw AppError.badRequest('Reading date is before the previous reading.');

    const consumed = last === null ? 0 : input.readingKwh - last;
    let chargeId: string | null = null;
    // First reading is the baseline at installation — no bill.
    if (last !== null && plan.tariffPerKwh !== null) {
      const energyKobo = Math.round(consumed * toKobo(plan.tariffPerKwh));
      const minKobo = plan.minimumMonthlyCharge ? toKobo(plan.minimumMonthlyCharge) : 0;
      const feeKobo = plan.fixedMonthlyFee ? toKobo(plan.fixedMonthlyFee) : 0;
      const totalKobo = Math.max(energyKobo, minKobo) + feeKobo;
      if (totalKobo > 0) {
        const c = await tx.planCharge.create({
          data: {
            planId,
            kind: 'METER_BILL',
            description: `Energy bill: ${consumed.toLocaleString('en-NG', { maximumFractionDigits: 3 })} kWh × ₦${Number(plan.tariffPerKwh)}${feeKobo ? ' + service fee' : ''}${energyKobo < minKobo ? ' (minimum charge applied)' : ''}`,
            amount: fromKobo(totalKobo),
            kwh: consumed,
            periodStart: plan.lastMeterAt,
            periodEnd: at,
            dueAt: new Date(at.getTime() + METER_BILL_DUE_DAYS * DAY),
          },
        });
        chargeId = c.id;
        await postThreadMessage(tx, { conversationId: plan.conversationId, senderId: actorId, fromBusiness: true, kind: 'PLAN', refId: plan.id, body: `New energy bill for ${plan.reference}: ${fmt(totalKobo)} for ${consumed.toLocaleString('en-NG')} kWh, due in ${METER_BILL_DUE_DAYS} days` });
      }
    }
    const reading = await tx.meterReading.create({ data: { planId, readingKwh: input.readingKwh, readingAt: at, consumedKwh: consumed, submittedById: actorId, note: input.note, photoUrl: input.photoUrl, chargeId } });
    await tx.paymentPlan.update({ where: { id: planId }, data: { lastMeterKwh: input.readingKwh, lastMeterAt: at } });
    return { reading, chargeId, consumedKwh: consumed };
  });
}

/* ───────────────────────────── billing cycle */

const LOCK_KEY = 7_340_211; // arbitrary, stable advisory-lock id for the billing job

/**
 * One pass of recurring billing. Safe to run concurrently from several API
 * instances: a Postgres advisory lock ensures only one does the work.
 */
export async function runBillingCycle(now = new Date()) {
  const [lock] = await prisma.$queryRaw<Array<{ ok: boolean }>>`SELECT pg_try_advisory_lock(${LOCK_KEY}) AS ok`;
  if (!lock?.ok) return { skipped: true };
  const stats = { reminded: 0, charged: 0, failed: 0, defaulted: 0 };
  try {
    // 1) Reminders a few days before due.
    const upcoming = await prisma.planCharge.findMany({
      where: { status: 'DUE', remindedAt: null, dueAt: { lte: new Date(now.getTime() + REMIND_DAYS_BEFORE * DAY), gt: now }, plan: { status: 'ACTIVE' } },
      include: { plan: { select: { id: true, reference: true, conversationId: true, organizationId: true, customerId: true, autoCharge: true, authorizationEnc: true } } },
      take: 500,
    });
    for (const c of upcoming) {
      const staff = await prisma.organizationMember.findFirst({ where: { organizationId: c.plan.organizationId, role: 'OWNER' }, select: { userId: true } });
      await prisma.$transaction(async (tx) => {
        await postThreadMessage(tx, {
          conversationId: c.plan.conversationId,
          senderId: staff?.userId ?? c.plan.customerId,
          fromBusiness: Boolean(staff),
          kind: 'PLAN',
          refId: c.plan.id,
          body: `Reminder: ${c.description} (${fmt(toKobo(c.amount))}) for ${c.plan.reference} is due ${c.dueAt.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}${c.plan.autoCharge && c.plan.authorizationEnc ? ' — it will be charged to your saved card automatically.' : '.'}`,
        });
        await tx.planCharge.update({ where: { id: c.id }, data: { remindedAt: now } });
      });
      stats.reminded++;
    }

    // 2) Automatic charges for due payments on consenting plans (limited retries, at most daily).
    if (paymentProvider()) {
      const due = await prisma.planCharge.findMany({
        where: {
          status: { in: ['DUE', 'FAILED'] },
          dueAt: { lte: now },
          kind: { in: ['INSTALLMENT', 'SUBSCRIPTION', 'METER_BILL'] satisfies PlanChargeKind[] },
          attempts: { lt: MAX_AUTO_ATTEMPTS },
          OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lt: new Date(now.getTime() - DAY) } }],
          plan: { status: { in: ['ACTIVE', 'DEFAULTED'] }, autoCharge: true, authorizationEnc: { not: null } },
        },
        select: { id: true },
        take: 200,
      });
      for (const c of due) {
        try {
          const r = await chargeSavedCard(c.id);
          if (r.applied) stats.charged++;
          else stats.failed++;
        } catch (err) {
          stats.failed++;
          logger.warn({ err, chargeId: c.id }, 'Automatic plan charge failed');
        }
      }
    }

    // 3) Flag plans with payments long overdue (vendor & customer are told; nothing is seized automatically).
    const overdueCut = new Date(now.getTime() - DEFAULT_AFTER_DAYS * DAY);
    const toDefault = await prisma.paymentPlan.findMany({
      where: { status: 'ACTIVE', type: { in: ['INSTALLMENT', 'METERED'] }, charges: { some: { status: { in: ['DUE', 'FAILED'] }, dueAt: { lt: overdueCut } } } },
      select: { id: true, reference: true, conversationId: true, customerId: true },
    });
    for (const p of toDefault) {
      await prisma.$transaction(async (tx) => {
        await tx.paymentPlan.update({ where: { id: p.id }, data: { status: 'DEFAULTED', defaultedAt: now } });
        await postThreadMessage(tx, { conversationId: p.conversationId, senderId: p.customerId, fromBusiness: false, kind: 'SYSTEM', refId: p.id, body: `Plan ${p.reference} has a payment more than ${DEFAULT_AFTER_DAYS} days overdue. Please pay or contact the provider to agree a way forward.` });
        await tx.auditLog.create({ data: { action: 'plan.defaulted', entityType: 'PaymentPlan', entityId: p.id } });
      });
      stats.defaulted++;
    }
    return stats;
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${LOCK_KEY})`;
  }
}

let timer: NodeJS.Timeout | null = null;
export function startBillingScheduler(intervalMs = 15 * 60_000) {
  if (timer) return;
  const tick = () => runBillingCycle().then((s) => ('skipped' in s ? undefined : logger.info(s, 'Billing cycle complete'))).catch((err) => logger.error({ err }, 'Billing cycle failed'));
  timer = setInterval(tick, intervalMs);
  timer.unref();
  setTimeout(tick, 30_000).unref();
}

/* ───────────────────────────── read model helpers */

export function planHealth(plan: { type: string; status: string; paidThrough: Date | null; periodsPaid: number; termPeriods: number | null }, charges: Array<{ status: string; dueAt: Date; amount: unknown }>) {
  const now = new Date();
  const open = charges.filter((c) => c.status === 'DUE' || c.status === 'FAILED');
  const overdue = open.filter((c) => c.dueAt < now);
  const next = open.filter((c) => c.dueAt >= now).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];
  return {
    overdueCount: overdue.length,
    overdueAmount: fromKobo(overdue.reduce((s, c) => s + toKobo(c.amount as number), 0)),
    nextDueAt: next?.dueAt ?? null,
    nextDueAmount: next ? Number(next.amount) : null,
    ...(plan.type === 'PAYG'
      ? {
          creditActive: Boolean(plan.paidThrough && plan.paidThrough > now) || plan.status === 'COMPLETED',
          ownershipProgress: plan.termPeriods ? Math.min(1, plan.periodsPaid / plan.termPeriods) : null,
        }
      : {}),
  };
}
