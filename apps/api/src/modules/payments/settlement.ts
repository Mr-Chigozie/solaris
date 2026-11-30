import { prisma } from '../../lib/prisma';
import { applyOrderCharge } from '../commerce/commerce.service';
import { applyPlanCharge } from '../plans/plans.service';
import type { VerifiedCharge } from './provider';

/**
 * Single entry point for a verified successful charge (webhook, browser verify,
 * mock checkout, saved-card charge). Routes to the order or payment-plan flow.
 * Both are idempotent.
 */
export async function applySuccessfulCharge(charge: VerifiedCharge) {
  if (charge.status !== 'success') return { applied: false, reason: `status ${charge.status}` };
  const payment = await prisma.payment.findUnique({ where: { providerRef: charge.reference }, select: { planChargeId: true } });
  if (payment?.planChargeId) return applyPlanCharge(charge);
  return applyOrderCharge(charge);
}
