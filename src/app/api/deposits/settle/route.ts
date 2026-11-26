import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { computeDepositSettlement } from '../../../../modules/deposits/deposit.service';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { depositId, action, type, amountRupees, description, redirect_to } = data;

    if (!depositId || !action) {
      return NextResponse.json({ error: 'depositId and action are required' }, { status: 400 });
    }

    const deposit = await prisma.deposit.findUnique({
      where: { id: depositId },
      include: { lease: { include: { unit: true } }, tenant: true },
    });

    if (!deposit) {
      return NextResponse.json({ error: 'Deposit record not found' }, { status: 404 });
    }

    if (action === 'deduct') {
      const amountPaise = BigInt(Math.round(Number(amountRupees || 0) * 100));
      if (amountPaise <= 0n || !description) {
        return NextResponse.json({ error: 'Positive amount and description are required' }, { status: 400 });
      }

      const deductionType =
        type === 'UNPAID_RENT_DEDUCTION' ? 'UNPAID_RENT_DEDUCTION' : 'DAMAGE_DEDUCTION';

      const summary = computeDepositSettlement(
        deposit.totalReceivedPaise,
        deposit.totalDeductedPaise,
        deposit.totalRefundedPaise,
        [{ type: deductionType, amountPaise, description }]
      );

      await prisma.$transaction(async (tx) => {
        await tx.depositTransaction.create({
          data: {
            organizationId: deposit.organizationId,
            depositId: deposit.id,
            type: deductionType,
            amountPaise,
            description,
          },
        });

        await tx.deposit.update({
          where: { id: deposit.id },
          data: {
            totalDeductedPaise: summary.totalDeductedPaise,
            totalHeldPaise: summary.refundableBalancePaise,
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId: deposit.organizationId,
            action: 'UPDATE',
            entityType: 'DEPOSIT',
            entityId: deposit.id,
            newValues: { deductionType, amountPaise: amountPaise.toString(), description },
            reason: description,
          },
        });
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/deposits'}?updated=deduction`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true, refundableBalancePaise: summary.refundableBalancePaise.toString() });
    }

    if (action === 'settle') {
      const summary = computeDepositSettlement(
        deposit.totalReceivedPaise,
        deposit.totalDeductedPaise,
        deposit.totalRefundedPaise,
        []
      );

      await prisma.$transaction(async (tx) => {
        if (summary.refundableBalancePaise > 0n) {
          await tx.depositTransaction.create({
            data: {
              organizationId: deposit.organizationId,
              depositId: deposit.id,
              type: 'REFUND',
              amountPaise: summary.refundableBalancePaise,
              description: description || 'Final move-out deposit refund settlement',
            },
          });
        }

        await tx.deposit.update({
          where: { id: deposit.id },
          data: {
            totalRefundedPaise: deposit.totalRefundedPaise + summary.refundableBalancePaise,
            totalHeldPaise: 0n,
            status: 'SETTLED',
            settledAt: new Date(),
          },
        });

        // Workflow 6: Mark Lease TERMINATED and Unit VACANT on move-out settlement
        await tx.lease.update({
          where: { id: deposit.leaseId },
          data: { status: 'TERMINATED' },
        });

        await tx.unit.update({
          where: { id: deposit.lease.unitId },
          data: { status: 'VACANT' },
        });

        await tx.tenant.update({
          where: { id: deposit.tenantId },
          data: { status: 'VACATED' },
        });

        await tx.auditLog.create({
          data: {
            organizationId: deposit.organizationId,
            action: 'STATUS_CHANGE',
            entityType: 'DEPOSIT',
            entityId: deposit.id,
            newValues: {
              status: 'SETTLED',
              refundedPaise: summary.refundableBalancePaise.toString(),
              unitStatus: 'VACANT',
            },
            reason: 'Move-out settlement completed',
          },
        });
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/deposits'}?updated=settled`, req.url), { status: 303 });
      }
      return NextResponse.json({
        success: true,
        status: 'SETTLED',
        refundedPaise: summary.refundableBalancePaise.toString(),
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Deposit settlement error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
