import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseRequestBody } from '@/lib/http/parse-body';
import { ensureDefaultPlansAndSubscription } from '@/modules/saas/plan.service';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { organizationId, action, planName, status, redirect_to } = data;

    if (!organizationId) {
      return NextResponse.json({ error: 'organizationId is required' }, { status: 400 });
    }

    const currentSub = await ensureDefaultPlansAndSubscription(organizationId);

    if (action === 'switch_plan') {
      const targetPlan = await prisma.plan.findUnique({ where: { name: planName } });
      if (!targetPlan) {
        return NextResponse.json({ error: 'Plan not found' }, { status: 404 });
      }

      const start = new Date();
      const end = new Date();
      end.setMonth(end.getMonth() + 1);

      await prisma.$transaction(async (tx) => {
        await tx.subscription.update({
          where: { id: currentSub.id },
          data: {
            planId: targetPlan.id,
            status: 'ACTIVE',
            currentPeriodStart: start,
            currentPeriodEnd: end,
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            action: 'UPDATE',
            entityType: 'SUBSCRIPTION',
            entityId: currentSub.id,
            oldValues: { plan: currentSub.plan.name },
            newValues: { plan: targetPlan.name },
            reason: `Switched SaaS subscription to ${targetPlan.name}`,
          },
        });
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/billing'}?updated=plan&plan=${targetPlan.name}`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true, plan: targetPlan.name });
    }

    if (action === 'simulate_dunning') {
      const nextStatus = status === 'ACTIVE' ? 'ACTIVE' : 'PAST_DUE';
      await prisma.$transaction(async (tx) => {
        await tx.subscription.update({
          where: { id: currentSub.id },
          data: { status: nextStatus },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            action: 'STATUS_CHANGE',
            entityType: 'SUBSCRIPTION',
            entityId: currentSub.id,
            newValues: { status: nextStatus },
            reason: `Simulated subscription dunning status: ${nextStatus}`,
          },
        });
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/billing'}?dunning=${nextStatus}`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true, status: nextStatus });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Subscription error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
