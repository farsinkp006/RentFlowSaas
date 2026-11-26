import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { getPaymentGateway } from '../../../../modules/payments/payment.factory';
import { allocatePaymentFIFO } from '../../../../modules/payments/reconciliation.service';
import { getNotificationProvider } from '../../../../modules/notifications/notification.factory';
import { NotificationChannel, NotificationTrigger, PaymentGatewayProvider } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data: rawBody, isFormSubmission } = await parseRequestBody(req);
    const headers = Object.fromEntries(req.headers.entries());
    const gateway = getPaymentGateway();

    // Verify webhook payload
    const { isValid, event } = await gateway.verifyWebhook(headers, rawBody);

    if (!isValid || !event) {
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 });
    }

    const providerEnum = gateway.providerName as PaymentGatewayProvider;
    const invoiceIdParam = rawBody.invoice_id as string | undefined;
    const redirectTo = (rawBody.redirect_to as string | undefined) || '/dev/simulator';

    // Idempotency: Check if this event was already processed
    const existingEvent = await prisma.webhookEvent.findUnique({
      where: {
        provider_eventId: {
          provider: providerEnum,
          eventId: event.eventId,
        },
      },
    });

    if (existingEvent && existingEvent.status === 'PROCESSED') {
      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirectTo}?msg=already_processed`, req.url), { status: 303 });
      }
      return NextResponse.json({ received: true, note: 'Event already processed' });
    }

    // Log Webhook event
    await prisma.webhookEvent.upsert({
      where: {
        provider_eventId: {
          provider: providerEnum,
          eventId: event.eventId,
        },
      },
      update: {},
      create: {
        provider: providerEnum,
        eventId: event.eventId,
        eventType: event.status === 'FAILED' ? 'payment.failed' : event.eventType,
        payload: rawBody,
        status: 'PENDING',
      },
    });

    // Resolve invoice by paymentLinkId or fallback invoice_id (for seeded invoices)
    const invoice = await prisma.invoice.findFirst({
      where: event.paymentLinkId
        ? { paymentLinkId: event.paymentLinkId }
        : invoiceIdParam
        ? { id: invoiceIdParam }
        : { id: '__none__' },
      include: { organization: true, tenant: true },
    });

    if (!invoice) {
      await prisma.webhookEvent.update({
        where: {
          provider_eventId: { provider: providerEnum, eventId: event.eventId },
        },
        data: { status: 'FAILED', errorMessage: 'No matching invoice found for payment link or invoice_id' },
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirectTo}?error=invoice_not_found`, req.url), { status: 303 });
      }
      return NextResponse.json({ received: true, warning: 'Invoice not found' });
    }

    const org = invoice.organization;
    const tenant = invoice.tenant;
    const notificationProvider = getNotificationProvider(NotificationChannel.WHATSAPP);

    if (event.status === 'FAILED') {
      await prisma.$transaction(async (tx) => {
        await tx.payment.create({
          data: {
            organizationId: org.id,
            tenantId: tenant.id,
            paymentNumber: `PAY-FAIL-${Date.now()}`,
            amountPaise: event.amountPaise,
            paymentDate: new Date(),
            method: 'GATEWAY_ONLINE',
            status: 'FAILED',
            gatewayProvider: providerEnum,
            gatewayPaymentId: event.paymentId,
            gatewayPaymentLinkId: event.paymentLinkId || invoice.paymentLinkId,
            notes: 'Simulated or gateway payment failure',
            isReconciled: false,
          },
        });

        await tx.webhookEvent.update({
          where: {
            provider_eventId: { provider: providerEnum, eventId: event.eventId },
          },
          data: { status: 'PROCESSED', processedAt: new Date(), errorMessage: 'Payment marked FAILED' },
        });
      });

      const formattedAmount = (Number(event.amountPaise) / 100).toLocaleString('en-IN');
      await notificationProvider.send({
        organizationId: org.id,
        tenantId: tenant.id,
        channel: NotificationChannel.WHATSAPP,
        trigger: NotificationTrigger.OVERDUE_REMINDER,
        recipient: tenant.whatsappNumber || tenant.phone,
        messageBody: `Payment Failed: Your UPI payment attempt of ₹${formattedAmount} for Invoice ${invoice.invoiceNumber} did not succeed. Please retry using your payment link.`,
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirectTo}?webhook=failed&invoice=${invoice.invoiceNumber}`, req.url), { status: 303 });
      }
      return NextResponse.json({ received: true, status: 'FAILED_RECORDED' });
    }

    // Successful payment reconciliation
    const paymentAmount = event.amountPaise > 0n ? event.amountPaise : invoice.balanceAmountPaise;
    const allocationResult = allocatePaymentFIFO(paymentAmount, [invoice], tenant.advanceBalancePaise);
    const receiptNumber = `${org.receiptPrefix}${org.receiptNextNumber}`;

    await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          organizationId: org.id,
          tenantId: tenant.id,
          paymentNumber: `PAY-GATEWAY-${Date.now()}`,
          amountPaise: paymentAmount,
          paymentDate: new Date(),
          method: 'GATEWAY_ONLINE',
          status: 'SUCCESS',
          gatewayProvider: providerEnum,
          gatewayPaymentId: event.paymentId,
          gatewayPaymentLinkId: event.paymentLinkId || invoice.paymentLinkId,
          utrOrReferenceNumber: event.utr,
          receiptNumber,
          isReconciled: true,
        },
      });

      for (const alloc of allocationResult.allocations) {
        await tx.paymentAllocation.create({
          data: {
            organizationId: org.id,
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
          where: { id: tenant.id },
          data: { advanceBalancePaise: allocationResult.surplusAdvanceBalancePaise },
        });
      }

      await tx.organization.update({
        where: { id: org.id },
        data: { receiptNextNumber: { increment: 1 } },
      });

      await tx.webhookEvent.update({
        where: {
          provider_eventId: { provider: providerEnum, eventId: event.eventId },
        },
        data: { status: 'PROCESSED', processedAt: new Date() },
      });
    });

    const formattedAmount = (Number(paymentAmount) / 100).toLocaleString('en-IN');
    await notificationProvider.send({
      organizationId: org.id,
      tenantId: tenant.id,
      channel: NotificationChannel.WHATSAPP,
      trigger: NotificationTrigger.PAYMENT_RECEIVED,
      recipient: tenant.whatsappNumber || tenant.phone,
      messageBody: `UPI Payment Successful! Received ₹${formattedAmount} for Invoice ${invoice.invoiceNumber}. Receipt No: ${receiptNumber}.`,
    });

    if (isFormSubmission) {
      return NextResponse.redirect(
        new URL(`${redirectTo}?webhook=success&receipt=${receiptNumber}`, req.url),
        { status: 303 }
      );
    }

    return NextResponse.json({ received: true, status: 'PROCESSED', receiptNumber });
  } catch (error: any) {
    console.error('Webhook processing error:', error);
    return NextResponse.json({ error: error.message || 'Webhook failed' }, { status: 500 });
  }
}
