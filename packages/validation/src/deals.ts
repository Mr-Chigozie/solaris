import { z } from 'zod';

/* ───────────────────────────── vocabulary */

export const DEAL_TYPES = ['DISCOUNT', 'BUNDLE', 'FREE_EXTRA', 'INSTALLMENT', 'PAYG', 'METERED', 'TRADE_IN', 'GROUP_BUY', 'WARRANTY', 'DIASPORA'] as const;
export type DealTypeName = (typeof DEAL_TYPES)[number];

/** Deal types that involve credit or selling energy: admin approval + licence attestation + payouts required. */
export const REGULATED_DEAL_TYPES: readonly DealTypeName[] = ['INSTALLMENT', 'PAYG', 'METERED'];
/** Deal types where the customer applies and receives a payment plan. */
export const PLAN_DEAL_TYPES: readonly DealTypeName[] = ['INSTALLMENT', 'PAYG', 'METERED'];

export const DEAL_TYPE_META: Record<DealTypeName, { label: string; short: string; blurb: string }> = {
  DISCOUNT: { label: 'Discount', short: 'Discount', blurb: 'Money off selected products or services for a limited time.' },
  BUNDLE: { label: 'Bundle / complete kit', short: 'Bundle', blurb: 'Panels, inverter, batteries and more at one package price.' },
  FREE_EXTRA: { label: 'Free extra', short: 'Free extra', blurb: 'Free installation, delivery, survey or maintenance with a purchase.' },
  INSTALLMENT: { label: 'Instalments', short: 'Instalments', blurb: 'Pay a deposit, then spread the rest over monthly payments.' },
  PAYG: { label: 'Pay-as-you-go', short: 'Pay small-small', blurb: 'Small deposit, then top up daily, weekly or monthly — own it at the end.' },
  METERED: { label: 'Metered / energy-as-a-service', short: 'Metered', blurb: 'No big upfront cost: pay per kWh or a fixed monthly fee while the provider owns the system.' },
  TRADE_IN: { label: 'Trade-in / upgrade', short: 'Trade-in', blurb: 'Get credit for your old batteries or inverter towards an upgrade.' },
  GROUP_BUY: { label: 'Group buy', short: 'Group buy', blurb: 'Better prices when enough neighbours in your estate or community join.' },
  WARRANTY: { label: 'Warranty & service plan', short: 'Warranty', blurb: 'Extended warranty or maintenance plan for peace of mind.' },
  DIASPORA: { label: 'Diaspora offer', short: 'Diaspora', blurb: 'Pay from abroad for solar for family in Nigeria.' },
};

const money = z.number().min(0).max(1_000_000_000);
const text = (max: number) => z.string().trim().max(max);

/* ───────────────────────────── per-type terms */

export const discountTermsSchema = z.object({
  type: z.literal('DISCOUNT'),
  kind: z.enum(['PERCENT', 'AMOUNT']),
  value: z.number().positive().max(1_000_000_000),
  appliesTo: z.enum(['SELECTED', 'ALL_PRODUCTS', 'ALL_SERVICES', 'EVERYTHING']),
  minOrder: money.optional(),
  code: text(30).optional(),
}).refine((t) => t.kind !== 'PERCENT' || t.value <= 90, { message: 'Percentage discounts can be at most 90%', path: ['value'] });

export const bundleTermsSchema = z.object({
  type: z.literal('BUNDLE'),
  bundlePrice: money.positive(),
  includesInstallation: z.boolean().default(false),
  includesDelivery: z.boolean().default(false),
  systemSizeKva: z.number().min(0).max(1000).optional(),
});

export const freeExtraTermsSchema = z.object({
  type: z.literal('FREE_EXTRA'),
  extra: z.enum(['INSTALLATION', 'DELIVERY', 'SITE_SURVEY', 'MAINTENANCE', 'OTHER']),
  details: text(300).min(3),
  minOrder: money.optional(),
});

export const installmentTermsSchema = z.object({
  type: z.literal('INSTALLMENT'),
  cashPrice: money.positive(),
  depositAmount: money,
  months: z.number().int().min(2).max(36),
  monthlyAmount: money.positive(),
  includesInstallation: z.boolean().default(true),
});

export const paygTermsSchema = z.object({
  type: z.literal('PAYG'),
  cashPrice: money.positive(),
  depositAmount: money,
  period: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
  periodAmount: money.positive(),
  /** Number of paid periods after which the customer owns the system. */
  termPeriods: z.number().int().min(1).max(2000),
  /** Periods covered by the deposit (paid-through date starts this far ahead). */
  depositCoversPeriods: z.number().int().min(0).max(365).default(0),
  minTopUpPeriods: z.number().int().min(1).max(365).default(1),
  /** Disclosure: the system can be remotely locked when credit runs out. */
  lockoutWhenUnpaid: z.boolean(),
  systemDescription: text(200).min(3),
});

export const meteredTermsSchema = z
  .object({
    type: z.literal('METERED'),
    pricingModel: z.enum(['PER_KWH', 'FIXED_MONTHLY']),
    tariffPerKwh: money.optional(),
    fixedMonthlyFee: money.optional(),
    minimumMonthlyCharge: money.optional(),
    installationFee: money.default(0),
    contractMonths: z.number().int().min(1).max(240),
    systemSizeKw: z.number().positive().max(10_000),
    maintenanceIncluded: z.boolean().default(true),
    buyoutOption: text(300).optional(),
  })
  .refine((t) => (t.pricingModel === 'PER_KWH' ? (t.tariffPerKwh ?? 0) > 0 : (t.fixedMonthlyFee ?? 0) > 0), {
    message: 'Set the tariff per kWh or the fixed monthly fee for this pricing model',
    path: ['tariffPerKwh'],
  });

export const tradeInTermsSchema = z.object({
  type: z.literal('TRADE_IN'),
  accepts: z.array(z.enum(['TUBULAR_BATTERY', 'LITHIUM_BATTERY', 'INVERTER', 'PANELS', 'GENERATOR'])).min(1),
  creditDescription: text(300).min(3),
  maxCredit: money.optional(),
  conditions: text(500).optional(),
});

export const groupBuyTermsSchema = z.object({
  type: z.literal('GROUP_BUY'),
  minParticipants: z.number().int().min(2).max(10_000),
  discountPercent: z.number().min(1).max(90),
  area: text(120).min(2),
});

export const warrantyTermsSchema = z.object({
  type: z.literal('WARRANTY'),
  coverage: text(300).min(3),
  years: z.number().min(0.5).max(25),
  price: money.optional(),
  includedWithPurchase: z.boolean().default(false),
});

export const diasporaTermsSchema = z.object({
  type: z.literal('DIASPORA'),
  details: text(500).min(3),
  statesCovered: z.array(text(60)).max(37).default([]),
  installationIncluded: z.boolean().default(true),
});

export const dealTermsSchema = z.discriminatedUnion('type', [
  discountTermsSchema,
  bundleTermsSchema,
  freeExtraTermsSchema,
  installmentTermsSchema,
  paygTermsSchema,
  meteredTermsSchema,
  tradeInTermsSchema,
  groupBuyTermsSchema,
  warrantyTermsSchema,
  diasporaTermsSchema,
]);
export type DealTerms = z.infer<typeof dealTermsSchema>;

/* ───────────────────────────── deal input */

export const dealItemInputSchema = z
  .object({
    productId: z.uuid().optional(),
    serviceId: z.uuid().optional(),
    quantity: z.number().int().min(1).max(1000).default(1),
  })
  .refine((i) => Boolean(i.productId) !== Boolean(i.serviceId), { message: 'Each item is either a product or a service' });

export const dealInputSchema = z.object({
  title: text(120).min(4),
  summary: text(200).min(10),
  description: text(5000).optional(),
  images: z.array(z.url().max(500)).max(8).default([]),
  terms: dealTermsSchema,
  items: z.array(dealItemInputSchema).max(30).default([]),
  states: z.array(text(60)).max(37).default([]),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
  maxRedemptions: z.number().int().min(1).max(1_000_000).optional(),
  /** Required for regulated types (instalments, PAYG, metered). */
  licenceRef: text(120).optional(),
  licenceAttested: z.boolean().default(false),
  /** false = save as draft; true = publish (or submit for review when regulated). */
  publish: z.boolean().default(true),
});
export type DealInputDto = z.infer<typeof dealInputSchema>;

export const dealSearchSchema = z.object({
  type: z.enum(DEAL_TYPES).optional(),
  state: text(60).optional(),
  q: text(80).optional(),
  seller: text(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(24),
});

export const dealReviewSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'PAUSE']),
  note: text(500).optional(),
});

/* ───────────────────────────── applications & plans */

export const dealApplicationSchema = z.object({
  fullName: text(120).min(2),
  phone: text(20).min(7),
  state: text(60).min(2),
  city: text(80).min(2),
  address: text(300).min(5),
  useCase: z.enum(['HOME', 'SHOP', 'OFFICE', 'SCHOOL', 'CLINIC', 'FARM', 'OTHER']),
  employment: z.enum(['SALARIED', 'SELF_EMPLOYED', 'BUSINESS_OWNER', 'STUDENT', 'RETIRED', 'OTHER']).optional(),
  monthlyIncomeRange: z.enum(['UNDER_100K', '100K_300K', '300K_700K', '700K_1_5M', 'OVER_1_5M']).optional(),
  designId: z.uuid().optional(),
  message: text(1000).optional(),
});
export type DealApplicationDto = z.infer<typeof dealApplicationSchema>;

export const dealEnquirySchema = z.object({ message: text(2000).min(1) });

export const applicationDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'DECLINE']),
  note: text(500).optional(),
});

export const acceptPlanSchema = z.object({
  /** Customer explicitly confirms they understand total cost, schedule and (for PAYG) lockout. */
  acknowledgeTerms: z.literal(true, { error: 'Please confirm you have read and understood the plan terms' }),
  /** Explicit consent to charge the card used for the deposit for future payments. */
  autoCharge: z.boolean().default(false),
});

export const paygTopUpSchema = z.object({ periods: z.number().int().min(1).max(366) });
export const autoChargeSchema = z.object({ autoCharge: z.boolean() });

export const meterReadingSchema = z.object({
  readingKwh: z.number().min(0).max(100_000_000),
  readingAt: z.coerce.date().optional(),
  note: text(300).optional(),
  photoUrl: z.url().max(500).optional(),
});

/* ───────────────────────────── shared disclosure maths (kobo-exact) */

const k = (n: number) => Math.round(n * 100);

/**
 * Total-cost disclosure for financing deals: what the customer pays in total
 * versus the cash price. Used identically by the API and the web app.
 */
export function financingSummary(t: DealTerms) {
  if (t.type === 'INSTALLMENT') {
    const totalKobo = k(t.depositAmount) + k(t.monthlyAmount) * t.months;
    return disclose(k(t.cashPrice), totalKobo, { deposit: t.depositAmount, perPeriod: t.monthlyAmount, period: 'MONTHLY' as const, periods: t.months });
  }
  if (t.type === 'PAYG') {
    const totalKobo = k(t.depositAmount) + k(t.periodAmount) * t.termPeriods;
    return disclose(k(t.cashPrice), totalKobo, { deposit: t.depositAmount, perPeriod: t.periodAmount, period: t.period, periods: t.termPeriods });
  }
  return null;
}

function disclose(cashKobo: number, totalKobo: number, extra: { deposit: number; perPeriod: number; period: 'DAILY' | 'WEEKLY' | 'MONTHLY'; periods: number }) {
  const extraCostKobo = totalKobo - cashKobo;
  return {
    cashPrice: cashKobo / 100,
    totalPayable: totalKobo / 100,
    costOfFinancing: extraCostKobo / 100,
    markupPercent: cashKobo > 0 ? Math.round((extraCostKobo / cashKobo) * 1000) / 10 : 0,
    ...extra,
  };
}

export const PERIOD_LABEL = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month' } as const;
