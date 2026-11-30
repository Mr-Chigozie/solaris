import { Router, type Request } from 'express';
import {
  applicationDecisionSchema,
  curationSchema,
  DEAL_TYPE_META,
  dealApplicationSchema,
  dealEnquirySchema,
  dealInputSchema,
  dealReviewSchema,
  dealSearchSchema,
  financingSummary,
  PERIOD_LABEL,
  PLAN_DEAL_TYPES,
  REGULATED_DEAL_TYPES,
  z,
  type DealApplicationDto,
  type DealInputDto,
  type DealTerms,
  type DealTypeName,
} from '@solaris/validation';
import type { Prisma } from '../../generated/prisma/client';
import { requireAdmin, requireAuth, requireOrgPermission } from '../../middleware/auth';
import { parseQuery, validateBody } from '../../middleware/validate';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../shared/errors';
import { ok } from '../../shared/http';
import { postThreadMessage, toKobo } from '../commerce/commerce.service';
import { orgCardOut, publicOrgSelect } from '../marketplace/serializers';
import { createPlanOffer } from '../plans/plans.service';
import { highlights, type ItemSnap } from './deal-highlights';
import { getSetting } from '../settings/settings.service';

export const dealsRouter = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const orgId = (req: Request) => (typeof req.params.orgId === 'string' && UUID_RE.test(req.params.orgId) ? req.params.orgId : undefined);
const idParam = (req: Request, name = 'id') => {
  const v = req.params[name];
  if (typeof v !== 'string' || !UUID_RE.test(v)) throw AppError.notFound();
  return v;
};
const naira = (n: number) => `₦${n.toLocaleString('en-NG', { maximumFractionDigits: 0 })}`;

/* ───────────────────────────── helpers */


async function resolveItems(organizationId: string, items: DealInputDto['items']): Promise<ItemSnap[]> {
  const pIds = items.flatMap((i) => (i.productId ? [i.productId] : []));
  const sIds = items.flatMap((i) => (i.serviceId ? [i.serviceId] : []));
  const [products, services] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: pIds }, organizationId, deletedAt: null } }),
    prisma.service.findMany({ where: { id: { in: sIds }, organizationId, deletedAt: null } }),
  ]);
  return items.map((i) => {
    if (i.productId) {
      const p = products.find((x) => x.id === i.productId);
      if (!p) throw AppError.badRequest('A selected product is not in your catalogue');
      return { productId: p.id, serviceId: null, quantity: i.quantity, snapshot: { name: p.name, price: p.price === null ? null : Number(p.price), image: p.images[0] ?? null, category: p.category } };
    }
    const s = services.find((x) => x.id === i.serviceId);
    if (!s) throw AppError.badRequest('A selected service is not in your catalogue');
    return { productId: null, serviceId: s.id, quantity: i.quantity, snapshot: { name: s.title, price: s.price === null ? null : Number(s.price), category: s.category } };
  });
}

/** Live = approved/active, in date, not hidden, seller verified & visible, capacity left. */
function liveDealWhere(now = new Date(), financing = true): Prisma.DealWhereInput {
  return {
    status: 'ACTIVE',
    deletedAt: null,
    hiddenAt: null,
    AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
    organization: { verification: 'VERIFIED', hiddenAt: null, deletedAt: null },
    ...(financing ? {} : { type: { notIn: [...PLAN_DEAL_TYPES] as DealTypeName[] } }),
  };
}

async function assertDealsEnabled(type?: DealTypeName) {
  const f = await getSetting('features');
  if (!f.deals) throw new AppError(503, 'FEATURE_DISABLED', 'Deals are temporarily unavailable.');
  if (type && PLAN_DEAL_TYPES.includes(type) && !f.financing) throw new AppError(503, 'FEATURE_DISABLED', 'Financing and metered plans are temporarily unavailable.');
}

/* ═══════════════════════════ business: manage deals */

async function saveDeal(req: Request, existing?: { id: string; status: string; reviewedAt: Date | null; termsJson: string }) {
  const dto = req.body as DealInputDto;
  const organizationId = orgId(req)!;
  const regulated = REGULATED_DEAL_TYPES.includes(dto.terms.type);
  if (dto.endsAt && dto.startsAt && dto.endsAt <= dto.startsAt) throw AppError.badRequest('End date must be after the start date');
  if (dto.terms.type === 'BUNDLE' && dto.items.length < 2) throw AppError.badRequest('A bundle needs at least two items');

  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { paystackSubaccountCode: true } });
  if (regulated && dto.publish) {
    if (!dto.licenceRef || !dto.licenceAttested) throw AppError.badRequest('Financing and metered deals need your licence / registration reference and a signed attestation.');
    if (!org.paystackSubaccountCode) throw new AppError(409, 'SELLER_PAYOUTS_NOT_READY', 'Connect a payout account before publishing plans — SOLARIS collects plan payments on your behalf.');
  }

  const items = await resolveItems(organizationId, dto.items);
  const h = highlights(dto.terms, items);
  const termsChanged = !existing || existing.termsJson !== JSON.stringify(dto.terms);
  const status = !dto.publish
    ? 'DRAFT'
    : regulated
      ? existing && existing.status === 'ACTIVE' && !termsChanged ? 'ACTIVE' : 'PENDING_REVIEW'
      : 'ACTIVE';

  const data = {
    type: dto.terms.type,
    status,
    title: dto.title,
    summary: dto.summary,
    description: dto.description ?? null,
    images: dto.images,
    terms: dto.terms as object,
    highlights: h as object,
    headlinePrice: h.headlinePrice,
    states: dto.states,
    startsAt: dto.startsAt ?? null,
    endsAt: dto.endsAt ?? null,
    maxRedemptions: dto.maxRedemptions ?? null,
    licenceRef: dto.licenceRef ?? null,
    ...(regulated && dto.licenceAttested ? { licenceAttestedAt: new Date(), licenceAttestedById: req.auth!.userId } : {}),
    ...(status === 'PENDING_REVIEW' ? { reviewNote: null, reviewedAt: null, reviewedById: null } : {}),
  } as const;

  const deal = await prisma.$transaction(async (tx) => {
    const d = existing
      ? await tx.deal.update({ where: { id: existing.id }, data: { ...data, items: { deleteMany: {}, create: items.map((i) => ({ ...i, snapshot: i.snapshot as object })) } } })
      : await tx.deal.create({ data: { ...data, organizationId, items: { create: items.map((i) => ({ ...i, snapshot: i.snapshot as object })) } } });
    await tx.auditLog.create({ data: { actorId: req.auth!.userId, action: existing ? 'deal.updated' : 'deal.created', entityType: 'Deal', entityId: d.id, metadata: { type: d.type, status: d.status } } });
    return d;
  });
  return deal;
}

dealsRouter.get('/organizations/:orgId/deals', requireAuth, requireOrgPermission(orgId, 'MANAGE_PRODUCTS'), async (req, res) => {
  const deals = await prisma.deal.findMany({
    where: { organizationId: orgId(req)!, deletedAt: null },
    orderBy: { updatedAt: 'desc' },
    include: { items: true, _count: { select: { applications: true, plans: true } } },
  });
  ok(res, deals.map((d) => ({ ...d, headlinePrice: d.headlinePrice === null ? null : Number(d.headlinePrice) })));
});

dealsRouter.get('/organizations/:orgId/deals/:id', requireAuth, requireOrgPermission(orgId, 'MANAGE_PRODUCTS'), async (req, res) => {
  const d = await prisma.deal.findFirst({ where: { id: idParam(req), organizationId: orgId(req)!, deletedAt: null }, include: { items: true } });
  if (!d) throw AppError.notFound('Deal not found');
  ok(res, d);
});

dealsRouter.post('/organizations/:orgId/deals', requireAuth, requireOrgPermission(orgId, 'MANAGE_PRODUCTS'), validateBody(dealInputSchema), async (req, res) => {
  ok(res, await saveDeal(req), 201);
});

dealsRouter.put('/organizations/:orgId/deals/:id', requireAuth, requireOrgPermission(orgId, 'MANAGE_PRODUCTS'), validateBody(dealInputSchema), async (req, res) => {
  const d = await prisma.deal.findFirst({ where: { id: idParam(req), organizationId: orgId(req)!, deletedAt: null } });
  if (!d) throw AppError.notFound('Deal not found');
  if (d.type !== (req.body as DealInputDto).terms.type) throw AppError.badRequest("A deal's type can't be changed — create a new deal instead.");
  // Existing plans keep their own frozen terms; editing only affects new applications.
  ok(res, await saveDeal(req, { id: d.id, status: d.status, reviewedAt: d.reviewedAt, termsJson: JSON.stringify(d.terms) }));
});

dealsRouter.post('/organizations/:orgId/deals/:id/status', requireAuth, requireOrgPermission(orgId, 'MANAGE_PRODUCTS'), validateBody(z.object({ status: z.enum(['ACTIVE', 'PAUSED', 'ENDED']) })), async (req, res) => {
  const d = await prisma.deal.findFirst({ where: { id: idParam(req), organizationId: orgId(req)!, deletedAt: null } });
  if (!d) throw AppError.notFound('Deal not found');
  const next = req.body.status as 'ACTIVE' | 'PAUSED' | 'ENDED';
  if (next === 'ACTIVE') {
    if (REGULATED_DEAL_TYPES.includes(d.type as DealTypeName) && !d.reviewedAt) throw AppError.conflict('This deal is waiting for SOLARIS review.');
    if (!['PAUSED', 'ACTIVE'].includes(d.status)) throw AppError.conflict(`A ${d.status.toLowerCase().replace('_', ' ')} deal can't be resumed.`);
  }
  ok(res, await prisma.deal.update({ where: { id: d.id }, data: { status: next } }));
});

dealsRouter.delete('/organizations/:orgId/deals/:id', requireAuth, requireOrgPermission(orgId, 'MANAGE_PRODUCTS'), async (req, res) => {
  const { count } = await prisma.deal.updateMany({ where: { id: idParam(req), organizationId: orgId(req)!, deletedAt: null }, data: { status: 'ENDED', deletedAt: new Date() } });
  if (!count) throw AppError.notFound('Deal not found');
  ok(res, { deleted: true });
});

/* ═══════════════════════════ public */

const dealCardSelect = {
  id: true, type: true, title: true, summary: true, images: true, highlights: true, endsAt: true, isFeatured: true, states: true,
  maxRedemptions: true, redemptions: true, createdAt: true,
  organization: { select: publicOrgSelect },
} as const;

dealsRouter.get('/deals', async (req, res) => {
  await assertDealsEnabled();
  const f = parseQuery(dealSearchSchema, req);
  const { financing } = await getSetting('features');
  const where: Prisma.DealWhereInput = {
    ...liveDealWhere(new Date(), financing),
    ...(f.type ? { type: f.type } : {}),
    ...(f.seller ? { organization: { ...liveDealWhere().organization as object, slug: f.seller } } : {}),
  };
  const and: Prisma.DealWhereInput[] = [...((where.AND as Prisma.DealWhereInput[]) ?? [])];
  if (f.q) and.push({ OR: [{ title: { contains: f.q, mode: 'insensitive' } }, { summary: { contains: f.q, mode: 'insensitive' } }] });
  if (f.state) and.push({ OR: [{ states: { has: f.state } }, { states: { isEmpty: true }, organization: { OR: [{ state: f.state }, { serviceStates: { has: f.state } }] } }] });
  where.AND = and;

  const [items, total] = await prisma.$transaction([
    prisma.deal.findMany({ where, orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }], skip: (f.page - 1) * f.pageSize, take: f.pageSize, select: dealCardSelect }),
    prisma.deal.count({ where }),
  ]);
  ok(res, items.map((d) => ({ ...d, organization: orgCardOut(d.organization) })), 200, { page: f.page, pageSize: f.pageSize, total });
});

dealsRouter.get('/deals/:id', async (req, res) => {
  await assertDealsEnabled();
  const { financing } = await getSetting('features');
  const d = await prisma.deal.findFirst({
    where: { ...liveDealWhere(new Date(), financing), id: idParam(req) },
    select: { ...dealCardSelect, description: true, terms: true, startsAt: true, licenceRef: true, items: { select: { productId: true, serviceId: true, quantity: true, snapshot: true, product: { select: { slug: true } } } } },
  });
  if (!d) throw AppError.notFound('Deal not found');
  const participants = d.type === 'GROUP_BUY' ? await prisma.dealApplication.count({ where: { dealId: d.id, status: { in: ['SUBMITTED', 'APPROVED'] } } }) : undefined;
  ok(res, { ...d, organization: orgCardOut(d.organization), financing: financingSummary(d.terms as unknown as DealTerms), participants });
});

/* ═══════════════════════════ customer actions */

/** Find or start the customer ↔ business thread about this deal. */
async function dealConversation(tx: Prisma.TransactionClient, dealId: string, organizationId: string, customerId: string, subject: string) {
  const existing = await tx.conversation.findFirst({ where: { customerId, organizationId, contextType: 'DEAL', contextId: dealId } });
  return existing ?? tx.conversation.create({ data: { customerId, organizationId, subject, contextType: 'DEAL', contextId: dealId } });
}

async function liveDealFor(req: Request) {
  const id = idParam(req);
  const d = await prisma.deal.findFirst({ where: { ...liveDealWhere(), id } });
  if (!d) throw AppError.notFound('This deal is no longer available');
  await assertDealsEnabled(d.type as DealTypeName);
  if (d.maxRedemptions !== null && d.redemptions >= d.maxRedemptions) throw AppError.conflict('This deal has reached its limit.');
  const member = await prisma.organizationMember.findUnique({ where: { userId_organizationId: { userId: req.auth!.userId, organizationId: d.organizationId } } });
  if (member) throw AppError.badRequest("You can't take up your own business's deal");
  return d;
}

/** Discounts, bundles, free extras, trade-ins, warranties, diaspora: start a conversation with the seller. */
dealsRouter.post('/deals/:id/enquire', requireAuth, validateBody(dealEnquirySchema), async (req, res) => {
  const d = await liveDealFor(req);
  if (PLAN_DEAL_TYPES.includes(d.type as DealTypeName) || d.type === 'GROUP_BUY') throw AppError.badRequest('Use "Apply" or "Join" for this deal.');
  const userId = req.auth!.userId;
  const conv = await prisma.$transaction(async (tx) => {
    const c = await dealConversation(tx, d.id, d.organizationId, userId, `Deal: ${d.title}`);
    await postThreadMessage(tx, { conversationId: c.id, senderId: userId, fromBusiness: false, kind: 'TEXT', body: req.body.message });
    return c;
  });
  ok(res, { conversationId: conv.id }, 201);
});

/** PAYG / instalment / metered applications, and group-buy sign-ups. */
dealsRouter.post('/deals/:id/apply', requireAuth, validateBody(dealApplicationSchema), async (req, res) => {
  const d = await liveDealFor(req);
  const dto = req.body as DealApplicationDto;
  if (!PLAN_DEAL_TYPES.includes(d.type as DealTypeName) && d.type !== 'GROUP_BUY') throw AppError.badRequest('This deal does not take applications — send the seller a message instead.');
  const userId = req.auth!.userId;
  const open = await prisma.dealApplication.findFirst({ where: { dealId: d.id, customerId: userId, status: { in: ['SUBMITTED', 'APPROVED'] } } });
  if (open) throw AppError.conflict(d.type === 'GROUP_BUY' ? "You've already joined this group buy." : 'You already have an application for this deal.');
  if (dto.designId && !(await prisma.solarDesign.findFirst({ where: { id: dto.designId, userId } }))) throw AppError.badRequest('Design not found');

  const result = await prisma.$transaction(async (tx) => {
    const c = await dealConversation(tx, d.id, d.organizationId, userId, `${DEAL_TYPE_META[d.type as DealTypeName].label}: ${d.title}`);
    const { designId, message, ...details } = dto;
    const app = await tx.dealApplication.create({ data: { dealId: d.id, customerId: userId, organizationId: d.organizationId, conversationId: c.id, designId, details: details as object } });
    const lines = [
      d.type === 'GROUP_BUY' ? `Joined the group buy "${d.title}".` : `Applied for "${d.title}".`,
      `${details.fullName} · ${details.city}, ${details.state} · ${details.useCase.toLowerCase()}`,
      message ?? '',
    ].filter(Boolean);
    await postThreadMessage(tx, { conversationId: c.id, senderId: userId, fromBusiness: false, kind: 'SYSTEM', refId: app.id, body: lines.join('\n') });
    await tx.auditLog.create({ data: { actorId: userId, action: 'deal.applied', entityType: 'DealApplication', entityId: app.id, metadata: { dealId: d.id, type: d.type } } });
    return { applicationId: app.id, conversationId: c.id };
  });
  ok(res, result, 201);
});

dealsRouter.get('/deal-applications', requireAuth, async (req, res) => {
  const rows = await prisma.dealApplication.findMany({
    where: { customerId: req.auth!.userId },
    orderBy: { createdAt: 'desc' },
    include: { deal: { select: { id: true, title: true, type: true } }, organization: { select: { name: true, slug: true, logoUrl: true } }, plan: { select: { id: true, reference: true, status: true } } },
  });
  ok(res, rows);
});

/* ═══════════════════════════ business: applications */

dealsRouter.get('/organizations/:orgId/deal-applications', requireAuth, requireOrgPermission(orgId, 'MANAGE_ORDERS'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const rows = await prisma.dealApplication.findMany({
    where: { organizationId: orgId(req)!, ...(status ? { status: status as 'SUBMITTED' } : {}) },
    orderBy: { createdAt: 'desc' },
    include: {
      deal: { select: { id: true, title: true, type: true } },
      customer: { select: { firstName: true, lastName: true } },
      plan: { select: { id: true, reference: true, status: true } },
    },
  });
  ok(res, rows);
});

dealsRouter.post('/organizations/:orgId/deal-applications/:id/decision', requireAuth, requireOrgPermission(orgId, 'MANAGE_ORDERS'), validateBody(applicationDecisionSchema), async (req, res) => {
  const organizationId = orgId(req)!;
  const app = await prisma.dealApplication.findFirst({ where: { id: idParam(req), organizationId }, include: { deal: true } });
  if (!app) throw AppError.notFound('Application not found');
  if (app.status !== 'SUBMITTED') throw AppError.conflict(`This application is already ${app.status.toLowerCase()}.`);
  const userId = req.auth!.userId;
  const approve = req.body.decision === 'APPROVE';
  const makesPlan = approve && PLAN_DEAL_TYPES.includes(app.deal.type as DealTypeName);
  if (makesPlan) {
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { paystackSubaccountCode: true } });
    if (!org.paystackSubaccountCode) throw new AppError(409, 'SELLER_PAYOUTS_NOT_READY', 'Connect a payout account before offering plans.');
  }

  const result = await prisma.$transaction(async (tx) => {
    const { count } = await tx.dealApplication.updateMany({
      where: { id: app.id, status: 'SUBMITTED' },
      data: { status: approve ? 'APPROVED' : 'DECLINED', decisionNote: req.body.note, decidedAt: new Date(), decidedById: userId },
    });
    if (!count) throw AppError.conflict('This application was just updated.');
    let planId: string | null = null;
    if (makesPlan) {
      const plan = await createPlanOffer(tx, { deal: app.deal, applicationId: app.id, customerId: app.customerId, conversationId: app.conversationId, actorId: userId });
      planId = plan.id;
      await tx.deal.update({ where: { id: app.dealId }, data: { redemptions: { increment: 1 } } });
      await postThreadMessage(tx, { conversationId: app.conversationId, senderId: userId, fromBusiness: true, kind: 'PLAN', refId: plan.id, body: `Your application was approved — review and accept payment plan ${plan.reference}` });
    } else {
      await postThreadMessage(tx, {
        conversationId: app.conversationId,
        senderId: userId,
        fromBusiness: true,
        kind: 'SYSTEM',
        refId: app.id,
        body: approve ? `Your ${app.deal.type === 'GROUP_BUY' ? 'group-buy place' : 'application'} for "${app.deal.title}" is confirmed.${req.body.note ? ` ${req.body.note}` : ''}` : `Your application for "${app.deal.title}" was not approved.${req.body.note ? ` Reason: ${req.body.note}` : ''}`,
      });
    }
    await tx.auditLog.create({ data: { actorId: userId, action: approve ? 'deal_application.approved' : 'deal_application.declined', entityType: 'DealApplication', entityId: app.id, metadata: { planId } } });
    return { id: app.id, status: approve ? 'APPROVED' : 'DECLINED', planId };
  });
  ok(res, result);
});

/* ═══════════════════════════ admin review */

dealsRouter.get('/admin/deals', requireAuth, requireAdmin('MARKETPLACE_CURATOR'), async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'PENDING_REVIEW';
  const rows = await prisma.deal.findMany({
    where: { deletedAt: null, ...(status === 'ALL' ? {} : { status: status as 'PENDING_REVIEW' }) },
    orderBy: { updatedAt: 'desc' },
    take: 100,
    include: { organization: { select: { id: true, name: true, slug: true, verification: true, paystackSubaccountCode: true } }, items: true },
  });
  ok(res, rows.map(({ organization: { paystackSubaccountCode, ...o }, ...d }) => ({ ...d, organization: { ...o, payoutsConnected: Boolean(paystackSubaccountCode) }, financing: financingSummary(d.terms as unknown as DealTerms) })));
});

dealsRouter.post('/admin/deals/:id/review', requireAuth, requireAdmin('MARKETPLACE_CURATOR'), validateBody(dealReviewSchema), async (req, res) => {
  const d = await prisma.deal.findFirst({ where: { id: idParam(req), deletedAt: null } });
  if (!d) throw AppError.notFound('Deal not found');
  const { decision, note } = req.body as z.infer<typeof dealReviewSchema>;
  if (decision === 'APPROVE' && d.status !== 'PENDING_REVIEW' && d.status !== 'REJECTED') throw AppError.conflict('Only deals waiting for review can be approved.');
  const status = decision === 'APPROVE' ? 'ACTIVE' : decision === 'REJECT' ? 'REJECTED' : 'PAUSED';
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.deal.update({ where: { id: d.id }, data: { status, reviewNote: note, ...(decision === 'APPROVE' ? { reviewedAt: new Date(), reviewedById: req.auth!.userId } : {}) } });
    await tx.auditLog.create({ data: { actorId: req.auth!.userId, action: `deal.${decision.toLowerCase()}`, entityType: 'Deal', entityId: d.id, metadata: { note } } });
    return u;
  });
  ok(res, updated);
});

dealsRouter.patch('/admin/deals/:id/curation', requireAuth, requireAdmin('MARKETPLACE_CURATOR'), validateBody(curationSchema), async (req, res) => {
  const id = idParam(req);
  const body = req.body as z.infer<typeof curationSchema>;
  const d = await prisma.deal.update({
    where: { id },
    data: {
      ...(body.isFeatured !== undefined ? { isFeatured: body.isFeatured } : {}),
      ...(body.hidden !== undefined ? { hiddenAt: body.hidden ? new Date() : null } : {}),
    },
  }).catch(() => {
    throw AppError.notFound('Deal not found');
  });
  await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'deal.curation_changed', entityType: 'Deal', entityId: id, metadata: body } });
  ok(res, d);
});
