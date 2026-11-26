import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseRequestBody } from '@/lib/http/parse-body';
import { autopayProvider } from '@/modules/payments/autopay.service';
import { allocatePaymentFIFO } from '@/modules/payments/reconciliation.service';
import { getNotificationProvider } from '@/modules/notifications/notification.factory';
import { NotificationChannel, NotificationTrigger } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { action, tenantId, leaseId, invoiceId, redirect_to } = data;

    if (action === 'provision_va' && tenantId) {
      const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } });
      if (!tenant) return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });

      const va = await autopayProvider.createVirtualAccount(tenant.fullName, tenant.phone);
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: {
          virtualAccountId: va.virtualAccountId,
          virtualAccountNumber: va.accountNumber,
          virtualAccountIfsc: va.ifsc,
        },
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/billing'}?autopay=va_created`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true, virtualAccount: va });
    }

    if (action === 'setup_mandate' && leaseId) {
      const lease = await prisma.lease.findUnique({
        where: { id: leaseId },
        include: { tenants: { where: { isPrimaryPayer: true }, include: { tenant: true } } },
      });
      if (!lease) return NextResponse.json({ error: 'Lease not found' }, { status: 404 });

      const primaryTenant = lease.tenants[0]?.tenant;
      const mandate = await autopayProvider.createUpiMandate(
        lease.leaseNumber,
        lease.rentAmountPaise,
        primaryTenant?.phone || '+919999999999'
      );

      await prisma.lease.update({
        where: { id: lease.id },
        data: {
          autopayMandateId: mandate.mandateId,
          autopayStatus: mandate.status,
        },
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/billing'}?autopay=mandate_active`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true, mandate });
    }

    if (action === 'trigger_autodebit' && invoiceId) {
      const invoice = await prisma.invoice.findUnique({
        where: { id: invoiceId },
        include: { organization: true, tenant: true, lease: true },
      });

      if (!invoice || invoice.balanceAmountPaise <= 0n) {
        return NextResponse.json({ error: 'No unpaid balance for invoice' }, { status: 400 });
      }

      const org = invoice.organization;
      const tenant = invoice.tenant;
      const amountPaise = invoice.balanceAmountPaise;
      const allocationResult = allocatePaymentFIFO(amountPaise, [invoice], tenant.advanceBalancePaise);
      const receiptNumber = `${org.receiptPrefix}${org.receiptNextNumber}`;

      await prisma.$transaction(async (tx) => {
        const payment = await tx.payment.create({
          data: {
            organizationId: org.id,
            tenantId: tenant.id,
            paymentNumber: `PAY-AUTOPAY-${Date.now()}`,
            amountPaise,
            paymentDate: new Date(),
            method: 'UPI',
            status: 'SUCCESS',
            gatewayProvider: 'MOCK',
            gatewayPaymentId: `autopay_${invoice.lease.autopayMandateId || 'mandate'}_${Date.now()}`,
            utrOrReferenceNumber: `AUTOPAY/${Math.floor(100000000000 + Math.random() * 900000000000)}`,
            receiptNumber,
            notes: 'Collected automatically via UPI AutoPay Mandate',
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

        await tx.organization.update({
          where: { id: org.id },
          data: { receiptNextNumber: { increment: 1 } },
        });
      });

      const notifier = getNotificationProvider(NotificationChannel.WHATSAPP);
      const formattedAmount = (Number(amountPaise) / 100).toLocaleString('en-IN');
      await notifier.send({
        organizationId: org.id,
        tenantId: tenant.id,
        channel: NotificationChannel.WHATSAPP,
        trigger: NotificationTrigger.PAYMENT_RECEIVED,
        recipient: tenant.whatsappNumber || tenant.phone,
        messageBody: `UPI AutoPay Debited: ₹${formattedAmount} collected automatically for Invoice ${invoice.invoiceNumber}. Receipt: ${receiptNumber}.`,
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/billing'}?autopay=debited&receipt=${receiptNumber}`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true, receiptNumber });
    }

    return NextResponse.json({ error: 'Invalid AutoPay action' }, { status: 400 });
  } catch (error: any) {
    console.error('AutoPay API error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
