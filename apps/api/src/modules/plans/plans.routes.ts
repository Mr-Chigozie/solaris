import { Router, type Request } from 'express';
import { acceptPlanSchema, autoChargeSchema, financingSummary, meterReadingSchema, paygTopUpSchema, z, type DealTerms } from '@solaris/validation';
import { memberHasPermission, requireAuth, requireOrgPermission } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../shared/errors';
import { ok } from '../../shared/http';
import { postThreadMessage } from '../commerce/commerce.service';
import { applySuccessfulCharge } from '../payments/settlement';
import { requireProvider } from '../payments/provider';
import { acceptPlan, chargeSavedCard, createPaygTopUp, planHealth, recordMeterReading, startChargeCheckout } from './plans.service';

export const plansRouter = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const orgId = (req: Request) => (typeof req.params.orgId === 'string' && UUID_RE.test(req.params.orgId) ? req.params.orgId : undefined);
const idParam = (req: Request, name = 'id') => {
  const v = req.params[name];
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw AppError.notFound('Plan not found');
  return v;
};
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** JSON shape for a plan: Decimals → numbers, secrets stripped. */
function planMoney(plan: object): Record<string, unknown> {
  const p = plan as Record<string, unknown>;
  const { authorizationEnc: _secret, acceptedIp: _ip, ...rest } = p;
  return {
    ...rest,
    cashPrice: num(p.cashPrice),
    depositAmount: num(p.depositAmount),
    totalPayable: num(p.totalPayable),
    amountPaid: num(p.amountPaid),
    periodAmount: num(p.periodAmount),
    tariffPerKwh: num(p.tariffPerKwh),
    fixedMonthlyFee: num(p.fixedMonthlyFee),
    minimumMonthlyCharge: num(p.minimumMonthlyCharge),
    lastMeterKwh: num(p.lastMeterKwh),
  };
}

async function participant(id: string, userId: string) {
  const plan = await prisma.paymentPlan.findUnique({ where: { id } });
  if (!plan) throw AppError.notFound('Plan not found');
  if (plan.customerId === userId) return { plan, side: 'customer' as const, canManage: false };
  const m = await prisma.organizationMember.findUnique({ where: { userId_organizationId: { userId, organizationId: plan.organizationId } }, select: { role: true, permissions: true } });
  if (m && (memberHasPermission(m, 'MANAGE_ORDERS') || memberHasPermission(m, 'MESSAGE_CUSTOMERS'))) return { plan, side: 'business' as const, canManage: memberHasPermission(m, 'MANAGE_ORDERS') };
  throw AppError.notFound('Plan not found');
}

/* ═══════════════════════════ customer & shared */

plansRouter.get('/plans', requireAuth, async (req, res) => {
  const rows = await prisma.paymentPlan.findMany({
    where: { customerId: req.auth!.userId },
    orderBy: { updatedAt: 'desc' },
    include: { organization: { select: { id: true, name: true, slug: true, logoUrl: true } }, deal: { select: { title: true } }, charges: { select: { status: true, dueAt: true, amount: true } } },
  });
  ok(res, rows.map(({ charges, ...p }) => ({ ...planMoney(p), health: planHealth(p, charges) })));
});

plansRouter.get('/plans/:id', requireAuth, async (req, res) => {
  const { plan, side, canManage } = await participant(idParam(req), req.auth!.userId);
  const [charges, readings, organization, customer, deal] = await Promise.all([
    prisma.planCharge.findMany({ where: { planId: plan.id }, orderBy: [{ dueAt: 'asc' }, { sequence: 'asc' }] }),
    prisma.meterReading.findMany({ where: { planId: plan.id }, orderBy: { readingAt: 'desc' }, take: 24 }),
    prisma.organization.findUniqueOrThrow({ where: { id: plan.organizationId }, select: { id: true, name: true, slug: true, logoUrl: true, phone: true, verification: true, isPlatformOwned: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: plan.customerId }, select: { firstName: true, lastName: true } }),
    prisma.deal.findUniqueOrThrow({ where: { id: plan.dealId }, select: { id: true, title: true, type: true, licenceRef: true } }),
  ]);
  ok(res, {
    ...planMoney(plan),
    hasSavedCard: Boolean(plan.authorizationEnc),
    side,
    canManage,
    organization,
    customer,
    deal,
    disclosure: financingSummary(plan.terms as unknown as DealTerms),
    health: planHealth(plan, charges),
    charges: charges.map((c) => ({ ...c, amount: num(c.amount), kwh: num(c.kwh) })),
    readings: readings.map((r) => ({ ...r, readingKwh: num(r.readingKwh), consumedKwh: num(r.consumedKwh) })),
  });
});

plansRouter.post('/plans/:id/accept', requireAuth, validateBody(acceptPlanSchema), async (req, res) => {
  const plan = await acceptPlan(idParam(req), req.auth!.userId, req.body.autoCharge, req.ip);
  ok(res, { id: plan.id, status: plan.status });
});

plansRouter.post('/plans/:id/decline', requireAuth, validateBody(z.object({ reason: z.string().trim().max(300).optional() })), async (req, res) => {
  const { plan, side } = await participant(idParam(req), req.auth!.userId);
  if (side !== 'customer') throw AppError.forbidden();
  if (!['OFFERED', 'AWAITING_DEPOSIT'].includes(plan.status)) throw AppError.conflict('This plan can no longer be declined here — contact the provider.');
  await prisma.$transaction(async (tx) => {
    await tx.paymentPlan.update({ where: { id: plan.id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: req.body.reason ?? 'Declined by customer' } });
    await tx.planCharge.updateMany({ where: { planId: plan.id, status: { in: ['DUE', 'FAILED'] } }, data: { status: 'CANCELLED' } });
    await postThreadMessage(tx, { conversationId: plan.conversationId, senderId: req.auth!.userId, fromBusiness: false, kind: 'SYSTEM', refId: plan.id, body: `Declined payment plan ${plan.reference}${req.body.reason ? `: ${req.body.reason}` : ''}` });
  });
  ok(res, { id: plan.id, status: 'CANCELLED' });
});

/** Pay a specific due charge: hosted checkout (any channel) or the saved card. */
plansRouter.post('/plans/:id/charges/:chargeId/pay', requireAuth, validateBody(z.object({ useSavedCard: z.boolean().default(false) })), async (req, res) => {
  const { plan, side } = await participant(idParam(req), req.auth!.userId);
  if (side !== 'customer') throw AppError.forbidden('Only the customer can pay');
  if (!['AWAITING_DEPOSIT', 'ACTIVE', 'DEFAULTED'].includes(plan.status)) throw AppError.conflict('This plan is not accepting payments.');
  const chargeId = idParam(req, 'chargeId');
  const charge = await prisma.planCharge.findFirst({ where: { id: chargeId, planId: plan.id } });
  if (!charge) throw AppError.notFound('Payment not found');
  if (req.body.useSavedCard) {
    const r = await chargeSavedCard(charge.id);
    return ok(res, { paid: Boolean(r.applied), reason: r.applied ? undefined : r.reason });
  }
  ok(res, await startChargeCheckout(charge.id));
});

plansRouter.post('/plans/:id/topup', requireAuth, validateBody(paygTopUpSchema.extend({ useSavedCard: z.boolean().default(false) })), async (req, res) => {
  const charge = await createPaygTopUp(idParam(req), req.auth!.userId, req.body.periods);
  if (req.body.useSavedCard) {
    const r = await chargeSavedCard(charge.id);
    return ok(res, { chargeId: charge.id, paid: Boolean(r.applied), reason: r.applied ? undefined : r.reason });
  }
  ok(res, { chargeId: charge.id, ...(await startChargeCheckout(charge.id)) });
});

plansRouter.patch('/plans/:id/auto-charge', requireAuth, validateBody(autoChargeSchema), async (req, res) => {
  const { plan, side } = await participant(idParam(req), req.auth!.userId);
  if (side !== 'customer') throw AppError.forbidden();
  // Turning auto-pay off also forgets the card; turning it on needs a new card payment to capture one.
  await prisma.paymentPlan.update({
    where: { id: plan.id },
    data: req.body.autoCharge ? { autoCharge: true } : { autoCharge: false, authorizationEnc: null, cardLast4: null, cardBrand: null, cardExpiry: null },
  });
  await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: req.body.autoCharge ? 'plan.autopay_on' : 'plan.autopay_off', entityType: 'PaymentPlan', entityId: plan.id } });
  ok(res, { autoCharge: req.body.autoCharge });
});

plansRouter.post('/plans/:id/verify-payment', requireAuth, validateBody(z.object({ reference: z.string().trim().min(6).max(100) })), async (req, res) => {
  const { plan } = await participant(idParam(req), req.auth!.userId);
  const payment = await prisma.payment.findFirst({ where: { providerRef: req.body.reference, planCharge: { planId: plan.id } } });
  if (!payment) throw AppError.notFound('Payment not found for this plan');
  if (payment.status !== 'SUCCEEDED') {
    const charge = await requireProvider().verify(payment.providerRef);
    if (charge.status === 'success') await applySuccessfulCharge(charge);
    else if (charge.status === 'failed' || charge.status === 'abandoned') await prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
  }
  const p = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id }, select: { status: true } });
  const pl = await prisma.paymentPlan.findUniqueOrThrow({ where: { id: plan.id }, select: { status: true } });
  ok(res, { paymentStatus: p.status, planStatus: pl.status });
});

/* ═══════════════════════════ business */

plansRouter.get('/organizations/:orgId/plans', requireAuth, requireOrgPermission(orgId, 'MANAGE_ORDERS'), async (req, res) => {
  const rows = await prisma.paymentPlan.findMany({
    where: { organizationId: orgId(req)! },
    orderBy: { updatedAt: 'desc' },
    include: { customer: { select: { firstName: true, lastName: true } }, deal: { select: { title: true } }, charges: { select: { status: true, dueAt: true, amount: true } } },
  });
  ok(res, rows.map(({ charges, ...p }) => ({ ...planMoney(p), health: planHealth(p, charges) })));
});

plansRouter.post('/organizations/:orgId/plans/:id/meter-readings', requireAuth, requireOrgPermission(orgId, 'MANAGE_ORDERS'), validateBody(meterReadingSchema), async (req, res) => {
  const r = await recordMeterReading(idParam(req), orgId(req)!, req.auth!.userId, req.body);
  ok(res, { readingId: r.reading.id, chargeId: r.chargeId, consumedKwh: r.consumedKwh }, 201);
});

/** Lightweight status for vendor device integrations (e.g. PAYG lock/unlock). */
plansRouter.get('/organizations/:orgId/plans/:id/status', requireAuth, requireOrgPermission(orgId, 'MANAGE_ORDERS'), async (req, res) => {
  const plan = await prisma.paymentPlan.findFirst({ where: { id: idParam(req), organizationId: orgId(req)! }, include: { charges: { select: { status: true, dueAt: true, amount: true } } } });
  if (!plan) throw AppError.notFound('Plan not found');
  const h = planHealth(plan, plan.charges);
  ok(res, { reference: plan.reference, status: plan.status, paidThrough: plan.paidThrough, owned: plan.status === 'COMPLETED' && plan.type !== 'METERED', ...h });
});
