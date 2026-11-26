import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { allocatePaymentFIFO } from '../../../../modules/payments/reconciliation.service';
import { getNotificationProvider } from '../../../../modules/notifications/notification.factory';
import { NotificationChannel, NotificationTrigger, PaymentMethod } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const {
      organizationId,
      tenantId,
      amountPaise,
      amountRupees,
      paymentMethod = 'UPI',
      utrOrReferenceNumber,
      notes,
      redirect_to,
    } = data;

    const computedPaise = amountPaise
      ? BigInt(amountPaise)
      : amountRupees
      ? BigInt(Math.round(Number(amountRupees) * 100))
      : 0n;

    if (!organizationId || !tenantId || computedPaise <= 0n) {
      return NextResponse.json(
        { error: 'organizationId, tenantId, and positive payment amount are required' },
        { status: 400 }
      );
    }

    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
    });

    if (!tenant) {
      return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });
    }

    // Fetch outstanding invoices for this tenant sorted by dueDate ascending (FIFO)
    const outstandingInvoices = await prisma.invoice.findMany({
      where: {
        organizationId,
        tenantId,
        status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
      },
      orderBy: { dueDate: 'asc' },
    });

    const allocationResult = allocatePaymentFIFO(
      computedPaise,
      outstandingInvoices,
      tenant.advanceBalancePaise
    );

    const nextReceiptNum = org.receiptNextNumber;
    const receiptNumber = `${org.receiptPrefix}${nextReceiptNum}`;

    const paymentRecord = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          organizationId,
          tenantId,
          paymentNumber: `PAY-${Date.now()}`,
          amountPaise: computedPaise,
          paymentDate: new Date(),
          method: paymentMethod as PaymentMethod,
          status: 'SUCCESS',
          gatewayProvider: 'MANUAL',
          utrOrReferenceNumber: utrOrReferenceNumber || 'OFFLINE_COLLECTION',
          receiptNumber,
          notes: notes || 'Recorded by owner',
          isReconciled: true,
        },
      });

      for (const alloc of allocationResult.allocations) {
        await tx.paymentAllocation.create({
          data: {
            organizationId,
            paymentId: payment.id,
            invoiceId: alloc.invoiceId,
            allocatedAmountPaise: alloc.allocatedAmountPaise,
          },
        });

        await tx.invoice.update({
          where: { id: alloc.invoiceId },
          data: {
            paidAmountPaise: alloc.newPaidAmountPaise,
            balanceAmountPaise: alloc.newBalanceAmountPaise,
            status: alloc.status,
          },
        });
      }

      if (allocationResult.surplusAdvanceBalancePaise !== tenant.advanceBalancePaise) {
        await tx.tenant.update({
          where: { id: tenantId },
          data: {
            advanceBalancePaise: allocationResult.surplusAdvanceBalancePaise,
          },
        });
      }

      await tx.organization.update({
        where: { id: organizationId },
        data: { receiptNextNumber: { increment: 1 } },
      });

      return payment;
    });

    const notificationProvider = getNotificationProvider(NotificationChannel.WHATSAPP);
    const formattedAmount = (Number(computedPaise) / 100).toLocaleString('en-IN');
    await notificationProvider.send({
      organizationId,
      tenantId,
      channel: NotificationChannel.WHATSAPP,
      trigger: NotificationTrigger.PAYMENT_RECEIVED,
      recipient: tenant.whatsappNumber || tenant.phone,
      messageBody: `Payment Confirmation: Received ₹${formattedAmount} from ${tenant.fullName} (${paymentMethod}). Receipt No: ${receiptNumber}. Thank you!`,
    });

    if (isFormSubmission) {
      const dest = redirect_to || '/';
      return NextResponse.redirect(
        new URL(`${dest}?payment=recorded&receipt=${receiptNumber}`, req.url),
        { status: 303 }
      );
    }

    return NextResponse.json({
      success: true,
      paymentId: paymentRecord.id,
      receiptNumber,
      allocations: allocationResult.allocations.map((a) => ({
        invoiceNumber: a.invoiceNumber,
        allocatedPaise: a.allocatedAmountPaise.toString(),
        newBalancePaise: a.newBalanceAmountPaise.toString(),
        isFullyPaid: a.isFullyPaid,
      })),
      surplusCreditPaise: allocationResult.surplusAdvanceBalancePaise.toString(),
    });
  } catch (error: any) {
    console.error('Record payment error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
