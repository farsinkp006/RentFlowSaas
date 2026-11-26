import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { getPaymentGateway } from '../../../../modules/payments/payment.factory';
import { getNotificationProvider, interpolateTemplate } from '../../../../modules/notifications/notification.factory';
import { NotificationChannel, NotificationTrigger } from '@prisma/client';
import { formatIndianDate } from '../../../../lib/formatters';
import { getAppUrl } from '@/lib/config/app-url';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { invoiceId, channel = 'WHATSAPP', redirect_to } = data;

    if (!invoiceId) {
      return NextResponse.json({ error: 'invoiceId is required' }, { status: 400 });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        tenant: true,
        lease: { include: { unit: true } },
      },
    });

    if (!invoice) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    // Ensure invoice has a payment link before sending reminder
    let paymentLinkUrl = invoice.paymentLinkUrl;
    if (!invoice.paymentLinkId) {
      const gateway = getPaymentGateway();
      const link = await gateway.createPaymentLink({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        amountPaise: invoice.balanceAmountPaise,
        description: `Rent due for ${invoice.lease.unit.unitNumber}`,
        customerName: invoice.tenant.fullName,
        customerPhone: invoice.tenant.phone,
      });
      paymentLinkUrl = link.paymentLinkUrl;

      await prisma.invoice.update({
        where: { id: invoice.id },
        data: { paymentLinkId: link.paymentLinkId, paymentLinkUrl },
      });
    }

    const selectedChannel = (channel as NotificationChannel) || NotificationChannel.WHATSAPP;
    const provider = getNotificationProvider(selectedChannel);
    const formattedAmount = (Number(invoice.balanceAmountPaise) / 100).toLocaleString('en-IN');

    const isOverdue = invoice.status === 'OVERDUE' || invoice.dueDate < new Date();
    const msg = interpolateTemplate(
      isOverdue
        ? 'OVERDUE REMINDER: Dear {tenant_name}, rent of ₹{amount} for {unit} ({invoice_number}) was due on {due_date}. Pay now via UPI: {payment_link}'
        : 'Dear {tenant_name}, reminder for rent of ₹{amount} for {unit} ({invoice_number}) due on {due_date}. Pay via UPI: {payment_link}',
      {
        tenant_name: invoice.tenant.fullName,
        amount: formattedAmount,
        unit: invoice.lease.unit.unitNumber,
        invoice_number: invoice.invoiceNumber,
        due_date: formatIndianDate(invoice.dueDate),
        payment_link: paymentLinkUrl || `${getAppUrl()}/portal`,
      }
    );

    const res = await provider.send({
      organizationId: invoice.organizationId,
      tenantId: invoice.tenantId,
      channel: selectedChannel,
      trigger: isOverdue ? NotificationTrigger.OVERDUE_REMINDER : NotificationTrigger.UPCOMING_DUE,
      recipient: invoice.tenant.whatsappNumber || invoice.tenant.phone,
      messageBody: msg,
    });

    if (isFormSubmission) {
      const dest = redirect_to || '/';
      return NextResponse.redirect(new URL(`${dest}?reminder=sent&invoice=${invoice.invoiceNumber}`, req.url), { status: 303 });
    }

    return NextResponse.json({ success: res.success, messageId: res.messageId });
  } catch (error: any) {
    console.error('Send reminder error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
