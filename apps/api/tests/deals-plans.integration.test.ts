/**
 * Deals & offers + payment plans (instalments, PAYG, metered) with recurring
 * billing, end to end on a real database using the mock payment provider.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { runBillingCycle } from '../src/modules/plans/plans.service';

const dbAvailable = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
const adminEmail = process.env.SEED_ADMIN_EMAIL;
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const app = createApp();
const run = randomUUID().slice(0, 8);
const emails: string[] = [];
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const DAY = 86_400_000;
const applicant = { fullName: 'Ada Okafor', phone: '08031234567', state: 'Lagos', city: 'Lekki', address: '12 Admiralty Way, Lekki', useCase: 'HOME' };

async function register(extra: Record<string, unknown> = {}) {
  const email = `deal-${run}-${emails.length}@example.com`;
  emails.push(email);
  const res = await request(app).post('/api/v1/auth/register').send({ email, password: 'SolarPower2026', firstName: 'Test', lastName: `D${emails.length}`, acceptTerms: true, ...extra }).expect(201);
  return { token: res.body.data.accessToken as string, user: res.body.data.user };
}

/** The dev server may hold the billing lock briefly; retry until this process gets it. */
async function billing(now: Date) {
  for (let i = 0; i < 10; i++) {
    const r = await runBillingCycle(now);
    if (!('skipped' in r)) return r;
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error('Could not acquire billing lock');
}

async function payViaCheckout(token: string, planId: string, chargeId: string) {
  const r = await request(app).post(`/api/v1/plans/${planId}/charges/${chargeId}/pay`).set(auth(token)).send({}).expect(200);
  await request(app).post(`/api/v1/payments/mock/${r.body.data.reference}/complete`).send({ outcome: 'success' }).expect(200);
  return r.body.data.reference as string;
}

let vendor: { token: string; orgId: string };
let customer: { token: string };
let outsider: { token: string };
let adminToken = '';
let panelId = '';
let inverterId = '';

const financeDeal = (terms: Record<string, unknown>, title: string) => ({
  title,
  summary: 'Affordable solar for your home with flexible payments',
  terms,
  licenceRef: 'FCCPC/TEST/001',
  licenceAttested: true,
});

beforeAll(async () => {
  if (!dbAvailable || !adminEmail || !adminPassword) return;
  const v = await register({ accountType: 'VENDOR', businessName: `Deals Co ${run}`, state: 'Lagos' });
  vendor = { token: v.token, orgId: v.user.memberships[0].organization.id };
  customer = { token: (await register()).token };
  outsider = { token: (await register()).token };
  adminToken = (await request(app).post('/api/v1/auth/login').send({ email: adminEmail, password: adminPassword }).expect(200)).body.data.accessToken;
  await request(app).patch(`/api/v1/admin/organizations/${vendor.orgId}/verification`).set(auth(adminToken)).send({ status: 'VERIFIED' }).expect(200);
  panelId = (await request(app).post(`/api/v1/organizations/${vendor.orgId}/products`).set(auth(vendor.token)).send({ name: `550W Panel ${run}`, category: 'SOLAR_PANEL', price: 165000, stockQuantity: 50, status: 'PUBLISHED' }).expect(201)).body.data.id;
  inverterId = (await request(app).post(`/api/v1/organizations/${vendor.orgId}/products`).set(auth(vendor.token)).send({ name: `5kVA Inverter ${run}`, category: 'INVERTER', price: 850000, stockQuantity: 10, status: 'PUBLISHED' }).expect(201)).body.data.id;
});

afterAll(async () => {
  if (dbAvailable) {
    const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true, memberships: { select: { organizationId: true } } } });
    const userIds = users.map((u) => u.id);
    const orgIds = users.flatMap((u) => u.memberships.map((m) => m.organizationId));
    const plans = await prisma.paymentPlan.findMany({ where: { organizationId: { in: orgIds } }, select: { id: true } });
    await prisma.payment.deleteMany({ where: { planCharge: { planId: { in: plans.map((p) => p.id) } } } });
    await prisma.paymentPlan.deleteMany({ where: { id: { in: plans.map((p) => p.id) } } });
    await prisma.dealApplication.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.deal.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.message.deleteMany({ where: { senderId: { in: userIds } } });
    await prisma.conversation.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.product.deleteMany({ where: { organizationId: { in: orgIds } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { entityId: { in: orgIds } }] } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  }
  await prisma.$disconnect();
});

describe.skipIf(!dbAvailable || !adminEmail)('deals & payment plans (database)', () => {
  it('simple deals go live immediately and compute headlines', async () => {
    const disc = await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token))
      .send({ title: `Black Friday ${run}`, summary: '15% off all panels this week only', terms: { type: 'DISCOUNT', kind: 'PERCENT', value: 15, appliesTo: 'ALL_PRODUCTS' } }).expect(201);
    expect(disc.body.data.status).toBe('ACTIVE');
    expect(disc.body.data.highlights.headline).toBe('15% off');

    await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token))
      .send({ title: `Kit ${run}`, summary: 'Complete 5kVA kit at one price', terms: { type: 'BUNDLE', bundlePrice: 1_500_000 }, items: [{ productId: inverterId }] }).expect(400); // needs 2+ items
    const bundle = await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token))
      .send({ title: `5kVA Kit ${run}`, summary: 'Complete 5kVA kit at one package price', terms: { type: 'BUNDLE', bundlePrice: 1_500_000, includesInstallation: true }, items: [{ productId: inverterId }, { productId: panelId, quantity: 6 }] }).expect(201);
    expect(bundle.body.data.highlights.saving).toBe(340_000); // 850,000 + 6×165,000 − 1,500,000

    const list = await request(app).get(`/api/v1/deals?q=${run}`).expect(200);
    expect(list.body.data.map((d: { type: string }) => d.type).sort()).toEqual(['BUNDLE', 'DISCOUNT']);

    // Enquiry opens a DEAL-context conversation; apply is refused for non-plan deals
    const enq = await request(app).post(`/api/v1/deals/${disc.body.data.id}/enquire`).set(auth(customer.token)).send({ message: 'Does this include the 550W panels?' }).expect(201);
    const thread = await request(app).get(`/api/v1/conversations/${enq.body.data.conversationId}`).set(auth(customer.token)).expect(200);
    expect(thread.body.data.context.type).toBe('DEAL');
    await request(app).post(`/api/v1/deals/${disc.body.data.id}/apply`).set(auth(customer.token)).send(applicant).expect(400);
  });

  it('regulated deals need licence + payouts, then admin approval before going public', async () => {
    const terms = { type: 'INSTALLMENT', cashPrice: 1_200_000, depositAmount: 300_000, months: 6, monthlyAmount: 170_000 };
    await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token)).send({ ...financeDeal(terms, `Instalments ${run}`), licenceAttested: false }).expect(400);
    const noPayouts = await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token)).send(financeDeal(terms, `Instalments ${run}`)).expect(409);
    expect(noPayouts.body.error.code).toBe('SELLER_PAYOUTS_NOT_READY');

    await request(app).put(`/api/v1/organizations/${vendor.orgId}/payouts`).set(auth(vendor.token)).send({ bankCode: '058', accountNumber: '1234567890' }).expect(200);
    const d = await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token)).send(financeDeal(terms, `Instalments ${run}`)).expect(201);
    expect(d.body.data.status).toBe('PENDING_REVIEW');
    // 300,000 + 6×170,000 = 1,320,000 vs 1,200,000 cash → 10% more
    expect(d.body.data.highlights.financing).toMatchObject({ totalPayable: 1_320_000, costOfFinancing: 120_000, markupPercent: 10 });
    await request(app).get(`/api/v1/deals/${d.body.data.id}`).expect(404);
    await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals/${d.body.data.id}/status`).set(auth(vendor.token)).send({ status: 'ACTIVE' }).expect(409);

    const queue = await request(app).get('/api/v1/admin/deals').set(auth(adminToken)).expect(200);
    expect(queue.body.data.map((x: { id: string }) => x.id)).toContain(d.body.data.id);
    await request(app).post(`/api/v1/admin/deals/${d.body.data.id}/review`).set(auth(customer.token)).send({ decision: 'APPROVE' }).expect(403);
    await request(app).post(`/api/v1/admin/deals/${d.body.data.id}/review`).set(auth(adminToken)).send({ decision: 'APPROVE', note: 'Licence checked' }).expect(200);
    const pub = await request(app).get(`/api/v1/deals/${d.body.data.id}`).expect(200);
    expect(pub.body.data.financing.markupPercent).toBe(10);
  });

  async function approvedPlanDeal(terms: Record<string, unknown>, title: string) {
    const d = await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token)).send(financeDeal(terms, title)).expect(201);
    await request(app).post(`/api/v1/admin/deals/${d.body.data.id}/review`).set(auth(adminToken)).send({ decision: 'APPROVE' }).expect(200);
    return d.body.data.id as string;
  }

  async function applyAndApprove(dealId: string) {
    const a = await request(app).post(`/api/v1/deals/${dealId}/apply`).set(auth(customer.token)).send(applicant).expect(201);
    await request(app).post(`/api/v1/deals/${dealId}/apply`).set(auth(customer.token)).send(applicant).expect(409);
    const dec = await request(app).post(`/api/v1/organizations/${vendor.orgId}/deal-applications/${a.body.data.applicationId}/decision`).set(auth(vendor.token)).send({ decision: 'APPROVE' }).expect(200);
    return dec.body.data.planId as string;
  }

  it('instalment plan: accept with consent → deposit → schedule → auto-charged to completion', async () => {
    const dealId = await approvedPlanDeal({ type: 'INSTALLMENT', cashPrice: 600_000, depositAmount: 150_000, months: 3, monthlyAmount: 160_000 }, `Inst ${run}`);
    const planId = await applyAndApprove(dealId);

    await request(app).get(`/api/v1/plans/${planId}`).set(auth(outsider.token)).expect(404);
    await request(app).post(`/api/v1/plans/${planId}/accept`).set(auth(customer.token)).send({ autoCharge: true }).expect(400); // must acknowledge
    await request(app).post(`/api/v1/plans/${planId}/accept`).set(auth(customer.token)).send({ acknowledgeTerms: true, autoCharge: true }).expect(200);

    let plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token)).expect(200)).body.data;
    expect(plan.status).toBe('AWAITING_DEPOSIT');
    expect(plan.disclosure).toMatchObject({ totalPayable: 630_000, costOfFinancing: 30_000 });
    const deposit = plan.charges.find((c: { kind: string }) => c.kind === 'DEPOSIT');
    const ref = await payViaCheckout(customer.token, planId, deposit.id);
    await request(app).post(`/api/v1/payments/mock/${ref}/complete`).send({ outcome: 'success' }).expect(200); // idempotent

    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token)).expect(200)).body.data;
    expect(plan.status).toBe('ACTIVE');
    expect(plan.hasSavedCard).toBe(true);
    expect(plan).not.toHaveProperty('authorizationEnc');
    expect(plan.amountPaid).toBe(150_000);
    expect(plan.charges.filter((c: { kind: string }) => c.kind === 'INSTALLMENT')).toHaveLength(3);

    // Reminders shortly before the first instalment; then auto-charge everything once due.
    const firstDue = new Date(plan.charges.find((c: { kind: string; sequence: number }) => c.kind === 'INSTALLMENT' && c.sequence === 1).dueAt);
    const r1 = await billing(new Date(firstDue.getTime() - 2 * DAY));
    expect(r1.reminded).toBeGreaterThanOrEqual(1);
    const r2 = await billing(new Date(firstDue.getTime() + 100 * DAY));
    expect(r2.charged).toBeGreaterThanOrEqual(3);

    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token)).expect(200)).body.data;
    expect(plan.status).toBe('COMPLETED');
    expect(plan.amountPaid).toBe(630_000);
    const commission = await prisma.payment.findMany({ where: { planCharge: { planId } }, select: { platformFee: true, status: true } });
    expect(commission.filter((p) => p.status === 'SUCCEEDED').every((p) => Number(p.platformFee) > 0)).toBe(true);
  });

  it('PAYG: deposit, top-ups extend paid-through, ownership at the end of the term', async () => {
    const dealId = await approvedPlanDeal(
      { type: 'PAYG', cashPrice: 250_000, depositAmount: 25_000, period: 'WEEKLY', periodAmount: 5_000, termPeriods: 52, depositCoversPeriods: 1, minTopUpPeriods: 2, lockoutWhenUnpaid: true, systemDescription: '1kVA home system with 2 panels' },
      `PAYG ${run}`,
    );
    const planId = await applyAndApprove(dealId);
    await request(app).post(`/api/v1/plans/${planId}/accept`).set(auth(customer.token)).send({ acknowledgeTerms: true }).expect(200);
    let plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    expect(plan.disclosure).toMatchObject({ totalPayable: 285_000, markupPercent: 14 });
    await payViaCheckout(customer.token, planId, plan.charges[0].id);
    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    expect(plan.status).toBe('ACTIVE');
    expect(plan.hasSavedCard).toBe(false); // no auto-pay consent → card not kept
    const paidThrough1 = new Date(plan.paidThrough).getTime();
    expect(plan.health.creditActive).toBe(true);

    await request(app).post(`/api/v1/plans/${planId}/topup`).set(auth(customer.token)).send({ periods: 1 }).expect(400); // min 2
    const top = await request(app).post(`/api/v1/plans/${planId}/topup`).set(auth(customer.token)).send({ periods: 4 }).expect(200);
    await request(app).post(`/api/v1/payments/mock/${top.body.data.reference}/complete`).send({ outcome: 'success' }).expect(200);
    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    expect(plan.periodsPaid).toBe(4);
    expect(new Date(plan.paidThrough).getTime()).toBeGreaterThanOrEqual(paidThrough1 + 4 * 7 * DAY - 2 * 3_600_000);

    const status = await request(app).get(`/api/v1/organizations/${vendor.orgId}/plans/${planId}/status`).set(auth(vendor.token)).expect(200);
    expect(status.body.data.creditActive).toBe(true);
    expect(status.body.data.owned).toBe(false);

    // Buy the rest of the term (capped at what's remaining) → ownership
    const rest = await request(app).post(`/api/v1/plans/${planId}/topup`).set(auth(customer.token)).send({ periods: 100 }).expect(200);
    await request(app).post(`/api/v1/payments/mock/${rest.body.data.reference}/complete`).send({ outcome: 'success' }).expect(200);
    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    expect(plan.status).toBe('COMPLETED');
    expect(plan.periodsPaid).toBe(52);
    expect(plan.amountPaid).toBe(285_000);
  });

  it('metered: baseline reading, kWh bills with minimum charge, validation, default flag', async () => {
    const dealId = await approvedPlanDeal(
      { type: 'METERED', pricingModel: 'PER_KWH', tariffPerKwh: 180, minimumMonthlyCharge: 20_000, installationFee: 50_000, contractMonths: 24, systemSizeKw: 10 },
      `Metered ${run}`,
    );
    const planId = await applyAndApprove(dealId);
    await request(app).post(`/api/v1/plans/${planId}/accept`).set(auth(customer.token)).send({ acknowledgeTerms: true }).expect(200);
    let plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    expect(plan.charges[0]).toMatchObject({ kind: 'DEPOSIT', description: 'Installation fee', amount: 50_000 });
    await payViaCheckout(customer.token, planId, plan.charges[0].id);

    const read = (kwh: number, code = 201) => request(app).post(`/api/v1/organizations/${vendor.orgId}/plans/${planId}/meter-readings`).set(auth(vendor.token)).send({ readingKwh: kwh }).expect(code);
    await request(app).post(`/api/v1/organizations/${vendor.orgId}/plans/${planId}/meter-readings`).set(auth(customer.token)).send({ readingKwh: 1 }).expect(403);
    expect((await read(1000)).body.data.chargeId).toBeNull(); // baseline
    const bill = await read(1500); // 500 kWh × ₦180 = ₦90,000
    expect(bill.body.data.consumedKwh).toBe(500);
    await read(1400, 400); // can't go backwards
    const small = await read(1550); // 50 kWh × 180 = 9,000 → minimum 20,000 applies

    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    const bills = plan.charges.filter((c: { kind: string }) => c.kind === 'METER_BILL');
    expect(bills.map((b: { amount: number }) => b.amount).sort()).toEqual([20_000, 90_000]);
    expect(bills.find((b: { id: string }) => b.id === small.body.data.chargeId).description).toContain('minimum charge');

    // No auto-pay → saved-card payment is refused; unpaid bills > 30 days overdue flag the plan.
    await request(app).post(`/api/v1/plans/${planId}/charges/${bills[0].id}/pay`).set(auth(customer.token)).send({ useSavedCard: true }).expect(409);
    await billing(new Date(Date.now() + 45 * DAY));
    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    expect(plan.status).toBe('DEFAULTED');
    // (health is computed against the real clock; the cycle above used a simulated date)
    expect(plan.charges.filter((c: { kind: string; status: string }) => c.kind === 'METER_BILL' && c.status === 'DUE')).toHaveLength(2);

    // Paying everything restores good standing
    for (const b of bills) await payViaCheckout(customer.token, planId, b.id);
    plan = (await request(app).get(`/api/v1/plans/${planId}`).set(auth(customer.token))).body.data;
    expect(plan.status).toBe('ACTIVE');
  });

  it('group buy tracks participants; paused deals disappear', async () => {
    const g = await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals`).set(auth(vendor.token))
      .send({ title: `Estate group buy ${run}`, summary: 'Lekki Gardens estate: 20% off when 10 homes join', terms: { type: 'GROUP_BUY', minParticipants: 10, discountPercent: 20, area: 'Lekki Gardens' } }).expect(201);
    await request(app).post(`/api/v1/deals/${g.body.data.id}/apply`).set(auth(customer.token)).send(applicant).expect(201);
    await request(app).post(`/api/v1/deals/${g.body.data.id}/apply`).set(auth(outsider.token)).send(applicant).expect(201);
    expect((await request(app).get(`/api/v1/deals/${g.body.data.id}`).expect(200)).body.data.participants).toBe(2);
    await request(app).post(`/api/v1/deals/${g.body.data.id}/apply`).set(auth(vendor.token)).send(applicant).expect(400); // own deal

    await request(app).post(`/api/v1/organizations/${vendor.orgId}/deals/${g.body.data.id}/status`).set(auth(vendor.token)).send({ status: 'PAUSED' }).expect(200);
    await request(app).get(`/api/v1/deals/${g.body.data.id}`).expect(404);
  });

  it('financing deals can be switched off platform-wide', async () => {
    const before = await prisma.siteSetting.findUnique({ where: { key: 'features' } });
    const current = (await request(app).get('/api/v1/site/config').expect(200)).body.data.features;
    await request(app).put('/api/v1/admin/settings/features').set(auth(adminToken)).send({ value: { ...current, financing: false } }).expect(200);
    const list = await request(app).get(`/api/v1/deals?q=${run}`).expect(200);
    expect(list.body.data.some((d: { type: string }) => ['INSTALLMENT', 'PAYG', 'METERED'].includes(d.type))).toBe(false);
    // restore exactly
    if (before) await prisma.siteSetting.update({ where: { key: 'features' }, data: { value: before.value as object, version: before.version } });
    else await prisma.siteSetting.delete({ where: { key: 'features' } });
    await prisma.siteSettingRevision.deleteMany({ where: { key: 'features', version: { gt: before?.version ?? 0 } } });
    const { invalidateSettingsCache } = await import('../src/modules/settings/settings.service');
    invalidateSettingsCache();
  });
});
