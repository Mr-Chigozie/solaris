import type { DealTerms, DealTypeName, financingSummary } from '@solaris/validation';
import type { OrgCard } from '@/features/marketplace/types';

export type Financing = NonNullable<ReturnType<typeof financingSummary>>;

export interface DealHighlights {
  headline: string;
  sub?: string;
  listPrice?: number;
  saving?: number;
  financing?: Financing;
}

export interface DealCardData {
  id: string;
  type: DealTypeName;
  title: string;
  summary: string;
  images: string[];
  highlights: DealHighlights | null;
  endsAt: string | null;
  isFeatured: boolean;
  states: string[];
  maxRedemptions: number | null;
  redemptions: number;
  organization: OrgCard;
}

export interface DealDetail extends DealCardData {
  description: string | null;
  terms: DealTerms;
  startsAt: string | null;
  licenceRef: string | null;
  financing: Financing | null;
  participants?: number;
  items: Array<{ productId: string | null; serviceId: string | null; quantity: number; snapshot: { name: string; price: number | null; image?: string | null }; product: { slug: string } | null }>;
}

export type PlanStatus = 'OFFERED' | 'AWAITING_DEPOSIT' | 'ACTIVE' | 'COMPLETED' | 'DEFAULTED' | 'CANCELLED';

export interface PlanCharge {
  id: string;
  kind: 'DEPOSIT' | 'INSTALLMENT' | 'PAYG_TOPUP' | 'METER_BILL' | 'SUBSCRIPTION';
  sequence: number | null;
  description: string;
  amount: number;
  dueAt: string;
  status: 'DUE' | 'PAID' | 'FAILED' | 'CANCELLED' | 'WAIVED';
  periods: number | null;
  kwh: number | null;
  paidAt: string | null;
  lastError: string | null;
}

export interface PlanHealth {
  overdueCount: number;
  overdueAmount: number;
  nextDueAt: string | null;
  nextDueAmount: number | null;
  creditActive?: boolean;
  ownershipProgress?: number | null;
}

export interface PlanSummary {
  id: string;
  reference: string;
  type: 'INSTALLMENT' | 'PAYG' | 'METERED';
  status: PlanStatus;
  amountPaid: number;
  totalPayable: number | null;
  paidThrough: string | null;
  updatedAt: string;
  deal: { title: string };
  organization?: { id: string; name: string; slug: string; logoUrl: string | null };
  customer?: { firstName: string; lastName: string };
  health: PlanHealth;
}

export interface PlanDetail extends PlanSummary {
  terms: DealTerms & { dealTitle: string; commissionRate: number };
  cashPrice: number | null;
  depositAmount: number;
  period: 'DAILY' | 'WEEKLY' | 'MONTHLY' | null;
  periodAmount: number | null;
  termPeriods: number | null;
  periodsPaid: number;
  tariffPerKwh: number | null;
  fixedMonthlyFee: number | null;
  minimumMonthlyCharge: number | null;
  contractMonths: number | null;
  lastMeterKwh: number | null;
  lastMeterAt: string | null;
  autoCharge: boolean;
  hasSavedCard: boolean;
  cardLast4: string | null;
  cardBrand: string | null;
  acceptedAt: string | null;
  activatedAt: string | null;
  completedAt: string | null;
  conversationId: string | null;
  side: 'customer' | 'business';
  canManage: boolean;
  organization: { id: string; name: string; slug: string; logoUrl: string | null; phone: string | null; verification: string; isPlatformOwned: boolean };
  customer: { firstName: string; lastName: string };
  deal: { id: string; title: string; type: DealTypeName; licenceRef: string | null } & { title: string };
  disclosure: Financing | null;
  charges: PlanCharge[];
  readings: Array<{ id: string; readingKwh: number; consumedKwh: number; readingAt: string; note: string | null; chargeId: string | null }>;
}

export const PLAN_STATUS_STYLE: Record<PlanStatus, { label: string; className: string }> = {
  OFFERED: { label: 'Offer — review & accept', className: 'bg-sun-400/15 text-sun-200' },
  AWAITING_DEPOSIT: { label: 'Awaiting deposit', className: 'bg-sun-400/15 text-sun-200' },
  ACTIVE: { label: 'Active', className: 'bg-volt-500/15 text-volt-300' },
  COMPLETED: { label: 'Completed', className: 'bg-volt-500/20 text-volt-200' },
  DEFAULTED: { label: 'Overdue', className: 'bg-red-500/15 text-red-200' },
  CANCELLED: { label: 'Cancelled', className: 'bg-white/[0.06] text-ink-400' },
};
