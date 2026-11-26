import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { generateInvoiceData } from '../../../../modules/billing/billing.engine';
import { getPaymentGateway } from '../../../../modules/payments/payment.factory';
import { getNotificationProvider } from '../../../../modules/notifications/notification.factory';
import { NotificationChannel, NotificationTrigger } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { organizationId, leaseId, billingCycleStart, billingCycleEnd, redirect_to } = data;

    if (!organizationId) {
      return NextResponse.json({ error: 'organizationId is required' }, { status: 400 });
    }

    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
    }

    // Query active lease(s)
    const leases = await prisma.lease.findMany({
      where: {
        organizationId,
        ...(leaseId ? { id: leaseId } : {}),
        status: 'ACTIVE',
      },
      include: {
        unit: true,
        tenants: {
          where: { isPrimaryPayer: true },
          include: { tenant: true },
        },
      },
    });

    const now = new Date();
    const cycleStart = billingCycleStart
      ? new Date(billingCycleStart)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const cycleEnd = billingCycleEnd
      ? new Date(billingCycleEnd)
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));

    const gateway = getPaymentGateway();
    const notificationProvider = getNotificationProvider(NotificationChannel.WHATSAPP);
    const results = [];
    let currentNextNum = org.invoiceNextNumber;

    for (const lease of leases) {
      const primaryTenant = lease.tenants[0]?.tenant;
      if (!primaryTenant) continue;

      // Idempotency Check: check if invoice already generated for this cycle
      const existing = await prisma.invoice.findFirst({
        where: {
          leaseId: lease.id,
          billingCycleStart: cycleStart,
          billingCycleEnd: cycleEnd,
        },
      });

      if (existing) {
        results.push({
          leaseId: lease.id,
          skipped: true,
          reason: 'Invoice already exists for this billing period',
          invoiceNumber: existing.invoiceNumber,
        });
        continue;
      }

      const invoiceNumber = `${org.invoicePrefix}${currentNextNum}`;
      currentNextNum += 1;

      const dueDate = new Date(
        Date.UTC(cycleStart.getUTCFullYear(), cycleStart.getUTCMonth(), lease.billingDay || 1)
      );

      const invoiceCalc = generateInvoiceData({
        organizationId: org.id,
        leaseId: lease.id,
        tenantId: primaryTenant.id,
        invoiceNumber,
        leaseStartDate: lease.startDate,
        billingCycleStart: cycleStart,
        billingCycleEnd: cycleEnd,
        dueDate,
        baseRentPaise: lease.rentAmountPaise,
        maintenanceAmountPaise: lease.maintenanceAmountPaise,
        escalationRule: {
          escalationPercentage: Number(lease.escalationPercentage),
          escalationPeriodMonths: lease.escalationPeriodMonths,
        },
        lateFeeRule: {
          type: lease.lateFeeType as any,
          amountPaise: lease.lateFeeAmountPaise,
          graceDays: lease.lateFeeGraceDays,
          capPaise: lease.lateFeeCapPaise,
        },
        isGstApplicable: lease.isGstApplicable,
        gstRatePercent: Number(lease.gstRatePercent),
      });

      // Create Payment Link via Active Gateway
      const paymentLink = await gateway.createPaymentLink({
        invoiceId: '',
        invoiceNumber,
        amountPaise: invoiceCalc.totalAmountPaise,
        description: `Rent for ${lease.unit.unitNumber} (${cycleStart.toLocaleString('default', { month: 'short' })} ${cycleStart.getUTCFullYear()})`,
        customerName: primaryTenant.fullName,
        customerPhone: primaryTenant.phone,
        customerEmail: primaryTenant.email || undefined,
      });

      await prisma.$transaction(async (tx) => {
        await tx.invoice.create({
          data: {
            organizationId: org.id,
            leaseId: lease.id,
            tenantId: primaryTenant.id,
            invoiceNumber,
            issueDate: cycleStart,
            dueDate,
            billingCycleStart: cycleStart,
            billingCycleEnd: cycleEnd,
            subtotalPaise: invoiceCalc.subtotalPaise,
            taxPaise: invoiceCalc.taxPaise,
            lateFeePaise: invoiceCalc.lateFeePaise,
            totalAmountPaise: invoiceCalc.totalAmountPaise,
            paidAmountPaise: 0n,
            balanceAmountPaise: invoiceCalc.totalAmountPaise,
            status: 'ISSUED',
            paymentLinkId: paymentLink.paymentLinkId,
            paymentLinkUrl: paymentLink.paymentLinkUrl,
            lineItems: {
              create: invoiceCalc.lineItems.map((item) => ({
                itemType: item.itemType,
                description: item.description,
                quantity: item.quantity,
                unitRatePaise: item.unitRatePaise,
                amountPaise: item.amountPaise,
                gstRatePercent: item.gstRatePercent,
                gstAmountPaise: item.gstAmountPaise,
                totalPaise: item.totalPaise,
              })),
            },
          },
        });

        await tx.organization.update({
          where: { id: org.id },
          data: { invoiceNextNumber: { increment: 1 } },
        });
      });

      // Send automated WhatsApp reminder with payment link
      const formattedAmount = (Number(invoiceCalc.totalAmountPaise) / 100).toLocaleString('en-IN');
      await notificationProvider.send({
        organizationId: org.id,
        tenantId: primaryTenant.id,
        channel: NotificationChannel.WHATSAPP,
        trigger: NotificationTrigger.UPCOMING_DUE,
        recipient: primaryTenant.whatsappNumber || primaryTenant.phone,
        messageBody: `Dear ${primaryTenant.fullName}, rent invoice ${invoiceNumber} for ₹${formattedAmount} (${lease.unit.unitNumber}) is generated. Due date: ${dueDate.toLocaleDateString('en-IN')}. Pay instantly via UPI: ${paymentLink.paymentLinkUrl}`,
      });

      results.push({
        leaseId: lease.id,
        skipped: false,
        invoiceNumber,
        totalAmountPaise: invoiceCalc.totalAmountPaise.toString(),
        paymentLinkUrl: paymentLink.paymentLinkUrl,
      });
    }

    const generatedCount = results.filter((r) => !r.skipped).length;
    if (isFormSubmission) {
      const dest = redirect_to || '/dev/simulator';
      return NextResponse.redirect(
        new URL(`${dest}?billing=done&generated=${generatedCount}&total=${results.length}`, req.url),
        { status: 303 }
      );
    }

    return NextResponse.json({
      success: true,
      generatedCount,
      results,
    });
  } catch (error: any) {
    console.error('Invoice generation error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
