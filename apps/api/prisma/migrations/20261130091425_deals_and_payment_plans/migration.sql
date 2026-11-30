-- CreateEnum
CREATE TYPE "DealType" AS ENUM ('DISCOUNT', 'BUNDLE', 'FREE_EXTRA', 'INSTALLMENT', 'PAYG', 'METERED', 'TRADE_IN', 'GROUP_BUY', 'WARRANTY', 'DIASPORA');

-- CreateEnum
CREATE TYPE "DealStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'PAUSED', 'ENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "PlanType" AS ENUM ('INSTALLMENT', 'PAYG', 'METERED');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('OFFERED', 'AWAITING_DEPOSIT', 'ACTIVE', 'COMPLETED', 'DEFAULTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BillingPeriod" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "PlanChargeKind" AS ENUM ('DEPOSIT', 'INSTALLMENT', 'PAYG_TOPUP', 'METER_BILL', 'SUBSCRIPTION');

-- CreateEnum
CREATE TYPE "PlanChargeStatus" AS ENUM ('DUE', 'PAID', 'FAILED', 'CANCELLED', 'WAIVED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ConversationContext" ADD VALUE 'DEAL';
ALTER TYPE "ConversationContext" ADD VALUE 'PLAN';

-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'PLAN';

-- DropForeignKey
ALTER TABLE "payments" DROP CONSTRAINT "payments_orderId_fkey";

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "planChargeId" UUID,
ALTER COLUMN "orderId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "deals" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "type" "DealType" NOT NULL,
    "status" "DealStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "description" TEXT,
    "images" TEXT[],
    "terms" JSONB NOT NULL,
    "highlights" JSONB,
    "headlinePrice" DECIMAL(14,2),
    "states" TEXT[],
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "maxRedemptions" INTEGER,
    "redemptions" INTEGER NOT NULL DEFAULT 0,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "hiddenAt" TIMESTAMP(3),
    "licenceRef" TEXT,
    "licenceAttestedAt" TIMESTAMP(3),
    "licenceAttestedById" UUID,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_items" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "productId" UUID,
    "serviceId" UUID,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "deal_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_applications" (
    "id" UUID NOT NULL,
    "dealId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "conversationId" UUID,
    "designId" UUID,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'SUBMITTED',
    "details" JSONB NOT NULL,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deal_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_plans" (
    "id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "type" "PlanType" NOT NULL,
    "status" "PlanStatus" NOT NULL DEFAULT 'OFFERED',
    "dealId" UUID NOT NULL,
    "applicationId" UUID,
    "customerId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "conversationId" UUID,
    "terms" JSONB NOT NULL,
    "cashPrice" DECIMAL(14,2),
    "depositAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalPayable" DECIMAL(14,2),
    "amountPaid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "period" "BillingPeriod",
    "periodAmount" DECIMAL(14,2),
    "termPeriods" INTEGER,
    "periodsPaid" INTEGER NOT NULL DEFAULT 0,
    "paidThrough" TIMESTAMP(3),
    "tariffPerKwh" DECIMAL(10,2),
    "fixedMonthlyFee" DECIMAL(14,2),
    "minimumMonthlyCharge" DECIMAL(14,2),
    "contractMonths" INTEGER,
    "lastMeterKwh" DECIMAL(14,3),
    "lastMeterAt" TIMESTAMP(3),
    "autoCharge" BOOLEAN NOT NULL DEFAULT false,
    "authorizationEnc" TEXT,
    "cardLast4" TEXT,
    "cardBrand" TEXT,
    "cardExpiry" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "acceptedIp" TEXT,
    "termsHash" TEXT,
    "activatedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "defaultedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_charges" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "kind" "PlanChargeKind" NOT NULL,
    "sequence" INTEGER,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "status" "PlanChargeStatus" NOT NULL DEFAULT 'DUE',
    "periods" INTEGER,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "kwh" DECIMAL(14,3),
    "paidAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meter_readings" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "readingKwh" DECIMAL(14,3) NOT NULL,
    "readingAt" TIMESTAMP(3) NOT NULL,
    "consumedKwh" DECIMAL(14,3) NOT NULL,
    "submittedById" UUID NOT NULL,
    "note" TEXT,
    "photoUrl" TEXT,
    "chargeId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meter_readings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deals_status_type_idx" ON "deals"("status", "type");

-- CreateIndex
CREATE INDEX "deals_organizationId_status_idx" ON "deals"("organizationId", "status");

-- CreateIndex
CREATE INDEX "deal_items_dealId_idx" ON "deal_items"("dealId");

-- CreateIndex
CREATE INDEX "deal_applications_dealId_status_idx" ON "deal_applications"("dealId", "status");

-- CreateIndex
CREATE INDEX "deal_applications_organizationId_status_idx" ON "deal_applications"("organizationId", "status");

-- CreateIndex
CREATE INDEX "deal_applications_customerId_idx" ON "deal_applications"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "payment_plans_reference_key" ON "payment_plans"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_plans_applicationId_key" ON "payment_plans"("applicationId");

-- CreateIndex
CREATE INDEX "payment_plans_customerId_status_idx" ON "payment_plans"("customerId", "status");

-- CreateIndex
CREATE INDEX "payment_plans_organizationId_status_idx" ON "payment_plans"("organizationId", "status");

-- CreateIndex
CREATE INDEX "plan_charges_planId_status_idx" ON "plan_charges"("planId", "status");

-- CreateIndex
CREATE INDEX "plan_charges_status_dueAt_idx" ON "plan_charges"("status", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "meter_readings_chargeId_key" ON "meter_readings"("chargeId");

-- CreateIndex
CREATE INDEX "meter_readings_planId_readingAt_idx" ON "meter_readings"("planId", "readingAt");

-- CreateIndex
CREATE INDEX "payments_planChargeId_idx" ON "payments"("planChargeId");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_planChargeId_fkey" FOREIGN KEY ("planChargeId") REFERENCES "plan_charges"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "deals_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_items" ADD CONSTRAINT "deal_items_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_items" ADD CONSTRAINT "deal_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_items" ADD CONSTRAINT "deal_items_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_applications" ADD CONSTRAINT "deal_applications_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_applications" ADD CONSTRAINT "deal_applications_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_applications" ADD CONSTRAINT "deal_applications_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_plans" ADD CONSTRAINT "payment_plans_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_plans" ADD CONSTRAINT "payment_plans_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "deal_applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_plans" ADD CONSTRAINT "payment_plans_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_plans" ADD CONSTRAINT "payment_plans_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_charges" ADD CONSTRAINT "plan_charges_planId_fkey" FOREIGN KEY ("planId") REFERENCES "payment_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meter_readings" ADD CONSTRAINT "meter_readings_planId_fkey" FOREIGN KEY ("planId") REFERENCES "payment_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meter_readings" ADD CONSTRAINT "meter_readings_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "plan_charges"("id") ON DELETE SET NULL ON UPDATE CASCADE;
