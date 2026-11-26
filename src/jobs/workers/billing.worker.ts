import { prisma } from '../../lib/db/prisma';
import { generateInvoiceData } from '../../modules/billing/billing.engine';
import { getPaymentGateway } from '../../modules/payments/payment.factory';
import { getNotificationProvider, interpolateTemplate } from '../../modules/notifications/notification.factory';
import { NotificationChannel, NotificationTrigger } from '@prisma/client';

/**
 * Daily billing job that scans all active leases across all organizations,
 * evaluates billing day, checks idempotency, creates invoices, generates payment links,
 * and notifies tenants.
 */
export async function runDailyBillingJob(targetDate: Date = new Date()) {
  const currentDay = targetDate.getDate();
  const currentMonthStart = new Date(Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), 1));
  const currentMonthEnd = new Date(Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth() + 1, 0));

  console.log(`[BILLING WORKER] Running daily billing sweep for day ${currentDay}...`);

  const activeLeases = await prisma.lease.findMany({
    where: {
      status: 'ACTIVE',
      billingDay: currentDay,
      startDate: { lte: targetDate },
      endDate: { gte: targetDate },
    },
    include: {
      organization: true,
      unit: { include: { property: true } },
      tenants: {
        where: { isPrimaryPayer: true },
        include: { tenant: true },
      },
    },
  });

  const gateway = getPaymentGateway();
  const notificationProvider = getNotificationProvider(NotificationChannel.WHATSAPP);

  for (const lease of activeLeases) {
    const primaryTenant = lease.tenants[0]?.tenant;
    if (!primaryTenant) continue;

    // Idempotency check: unique constraint on [leaseId, billingCycleStart, billingCycleEnd]
    const existing = await prisma.invoice.findFirst({
      where: {
        leaseId: lease.id,
        billingCycleStart: currentMonthStart,
        billingCycleEnd: currentMonthEnd,
      },
    });

    if (existing) {
      console.log(`[BILLING WORKER] Skipped: Invoice ${existing.invoiceNumber} already exists for lease ${lease.leaseNumber}`);
      continue;
    }

    const org = lease.organization;
    const invoiceNumber = `${org.invoicePrefix}${org.invoiceNextNumber}`;
    const dueDate = new Date(Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), lease.billingDay + (org.defaultGracePeriodDays || 5)));

    const invoiceCalc = generateInvoiceData({
      organizationId: org.id,
      leaseId: lease.id,
      tenantId: primaryTenant.id,
      invoiceNumber,
      leaseStartDate: lease.startDate,
      billingCycleStart: currentMonthStart,
      billingCycleEnd: currentMonthEnd,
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
      advanceCreditToApplyPaise: primaryTenant.advanceBalancePaise,
    });

    // Create payment link via active gateway
    const paymentLink = await gateway.createPaymentLink({
      invoiceId: '',
      invoiceNumber,
      amountPaise: invoiceCalc.balanceAmountPaise,
      description: `Rent for ${lease.unit.unitNumber} (${targetDate.toLocaleString('default', { month: 'short' })} ${targetDate.getFullYear()})`,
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
          issueDate: currentMonthStart,
          dueDate,
          billingCycleStart: currentMonthStart,
          billingCycleEnd: currentMonthEnd,
          subtotalPaise: invoiceCalc.subtotalPaise,
          taxPaise: invoiceCalc.taxPaise,
          lateFeePaise: invoiceCalc.lateFeePaise,
          totalAmountPaise: invoiceCalc.totalAmountPaise,
          paidAmountPaise: invoiceCalc.paidAmountPaise,
          balanceAmountPaise: invoiceCalc.balanceAmountPaise,
          status: invoiceCalc.balanceAmountPaise === 0n ? 'PAID' : 'ISSUED',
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

    // Dispatch WhatsApp Reminder
    const formattedAmount = (Number(invoiceCalc.balanceAmountPaise) / 100).toLocaleString('en-IN');
    const msg = interpolateTemplate(
      'Dear {tenant_name}, rent invoice {invoice_number} for ₹{amount} ({unit}) is generated. Due date: {due_date}. Pay via UPI: {payment_link}',
      {
        tenant_name: primaryTenant.fullName,
        invoice_number: invoiceNumber,
        amount: formattedAmount,
        unit: lease.unit.unitNumber,
        due_date: dueDate.toLocaleDateString('en-IN'),
        payment_link: paymentLink.paymentLinkUrl,
      }
    );

    await notificationProvider.send({
      organizationId: org.id,
      tenantId: primaryTenant.id,
      channel: NotificationChannel.WHATSAPP,
      trigger: NotificationTrigger.UPCOMING_DUE,
      recipient: primaryTenant.whatsappNumber || primaryTenant.phone,
      messageBody: msg,
    });
  }
}
