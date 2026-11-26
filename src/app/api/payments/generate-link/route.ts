import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { getPaymentGateway } from '../../../../modules/payments/payment.factory';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { invoiceId, redirect_to } = data;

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

    let paymentLinkId = invoice.paymentLinkId;
    let paymentLinkUrl = invoice.paymentLinkUrl;

    if (!paymentLinkId) {
      const gateway = getPaymentGateway();
      const link = await gateway.createPaymentLink({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        amountPaise: invoice.balanceAmountPaise,
        description: `Rent due for ${invoice.lease.unit.unitNumber} (${invoice.invoiceNumber})`,
        customerName: invoice.tenant.fullName,
        customerPhone: invoice.tenant.phone,
        customerEmail: invoice.tenant.email || undefined,
      });

      paymentLinkId = link.paymentLinkId;
      paymentLinkUrl = link.paymentLinkUrl;

      await prisma.invoice.update({
        where: { id: invoice.id },
        data: { paymentLinkId, paymentLinkUrl },
      });
    }

    if (isFormSubmission) {
      if (redirect_to === 'checkout' && paymentLinkId) {
        return NextResponse.redirect(new URL(`/dev/mock-pay/${paymentLinkId}`, req.url), { status: 303 });
      }
      return NextResponse.redirect(new URL(redirect_to || '/', req.url), { status: 303 });
    }

    return NextResponse.json({ success: true, paymentLinkId, paymentLinkUrl });
  } catch (error: any) {
    console.error('Generate link error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
