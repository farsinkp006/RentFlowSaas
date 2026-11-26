import { prisma } from '@/lib/db/prisma';

export interface PlanDefinition {
  name: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  maxUnits: number;
  pricePerUnitMonthlyPaise: bigint;
  features: {
    whatsappReminders: boolean;
    virtualAccounts: boolean;
    upiAutopay: boolean;
    esign: boolean;
    multiStaff: boolean;
  };
}

export const SAAS_PLANS: PlanDefinition[] = [
  {
    name: 'FREE',
    maxUnits: 5,
    pricePerUnitMonthlyPaise: 0n,
    features: {
      whatsappReminders: false,
      virtualAccounts: false,
      upiAutopay: false,
      esign: false,
      multiStaff: false,
    },
  },
  {
    name: 'STARTER',
    maxUnits: 25,
    pricePerUnitMonthlyPaise: 4900n, // ₹49 / unit / month
    features: {
      whatsappReminders: true,
      virtualAccounts: false,
      upiAutopay: false,
      esign: true,
      multiStaff: true,
    },
  },
  {
    name: 'PRO',
    maxUnits: 150,
    pricePerUnitMonthlyPaise: 3900n, // ₹39 / unit / month
    features: {
      whatsappReminders: true,
      virtualAccounts: true,
      upiAutopay: true,
      esign: true,
      multiStaff: true,
    },
  },
  {
    name: 'BUSINESS',
    maxUnits: 500,
    pricePerUnitMonthlyPaise: 2900n, // ₹29 / unit / month
    features: {
      whatsappReminders: true,
      virtualAccounts: true,
      upiAutopay: true,
      esign: true,
      multiStaff: true,
    },
  },
];

/**
 * Computes monthly SaaS subscription invoice in paise including 18% GST.
 */
export function calculateSubscriptionBillPaise(
  pricePerUnitMonthlyPaise: bigint,
  billableUnits: number,
  gstRatePercent: number = 18
): { subtotalPaise: bigint; gstPaise: bigint; totalPaise: bigint } {
  if (billableUnits < 0 || pricePerUnitMonthlyPaise < 0n) {
    throw new Error('Units and price cannot be negative');
  }
  const subtotalPaise = pricePerUnitMonthlyPaise * BigInt(billableUnits);
  const gstPaise = (subtotalPaise * BigInt(Math.round(gstRatePercent * 100))) / 10000n;
  return {
    subtotalPaise,
    gstPaise,
    totalPaise: subtotalPaise + gstPaise,
  };
}

/**
 * Checks whether an organization can add another unit under its plan limit.
 */
export function canAddUnit(
  currentUnitCount: number,
  maxUnits: number
): { allowed: boolean; remaining: number } {
  const remaining = Math.max(0, maxUnits - currentUnitCount);
  return {
    allowed: currentUnitCount < maxUnits,
    remaining,
  };
}

/**
 * Ensures default SaaS plans exist in DB and returns the organization's active subscription.
 */
export async function ensureDefaultPlansAndSubscription(organizationId: string) {
  for (const p of SAAS_PLANS) {
    await prisma.plan.upsert({
      where: { name: p.name },
      update: {
        maxUnits: p.maxUnits,
        pricePerUnitMonthlyPaise: p.pricePerUnitMonthlyPaise,
        features: p.features,
      },
      create: {
        name: p.name,
        maxUnits: p.maxUnits,
        pricePerUnitMonthlyPaise: p.pricePerUnitMonthlyPaise,
        features: p.features,
      },
    });
  }

  let sub = await prisma.subscription.findFirst({
    where: { organizationId },
    include: { plan: true },
    orderBy: { createdAt: 'desc' },
  });

  if (!sub) {
    const starterPlan = await prisma.plan.findUniqueOrThrow({ where: { name: 'STARTER' } });
    const start = new Date();
    const end = new Date();
    end.setMonth(end.getMonth() + 1);

    sub = await prisma.subscription.create({
      data: {
        organizationId,
        planId: starterPlan.id,
        status: 'ACTIVE',
        currentPeriodStart: start,
        currentPeriodEnd: end,
        gatewaySubscriptionId: `sub_rzp_mock_${organizationId.slice(-6)}`,
      },
      include: { plan: true },
    });
  }

  return sub;
}
