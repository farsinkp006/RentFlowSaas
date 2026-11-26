import crypto from 'crypto';
import {
  IPaymentGateway,
  CreatePaymentLinkParams,
  PaymentLinkResult,
  WebhookVerificationResult,
} from './payment.gateway';

export class RazorpayGateway implements IPaymentGateway {
  providerName = 'RAZORPAY';

  private keyId: string;
  private keySecret: string;
  private webhookSecret: string;

  constructor() {
    this.keyId = process.env.RAZORPAY_KEY_ID || '';
    this.keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    this.webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
  }

  async createPaymentLink(params: CreatePaymentLinkParams): Promise<PaymentLinkResult> {
    const authHeader = `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`;

    const payload = {
      amount: Number(params.amountPaise), // Razorpay takes paise
      currency: 'INR',
      accept_partial: false,
      description: params.description,
      customer: {
        name: params.customerName,
        contact: params.customerPhone,
        email: params.customerEmail,
      },
      notify: {
        sms: true,
        email: !!params.customerEmail,
      },
      reminder_enable: true,
      notes: {
        invoiceId: params.invoiceId,
        invoiceNumber: params.invoiceNumber,
      },
    };

    try {
      const res = await fetch('https://api.razorpay.com/v1/payment_links', {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Razorpay API error: ${res.status} ${errorText}`);
      }

      const data = await res.json();
      const amountRupees = (Number(params.amountPaise) / 100).toFixed(2);
      const upiIntentString = `upi://pay?pa=${this.keyId}@razorpay&pn=RentFlow&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(params.invoiceNumber)}`;

      return {
        paymentLinkId: data.id,
        paymentLinkUrl: data.short_url,
        qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(upiIntentString)}`,
        upiIntentString,
      };
    } catch (err: any) {
      console.error('Failed to create Razorpay payment link:', err);
      throw err;
    }
  }

  async verifyWebhook(
    headers: Record<string, string>,
    payload: string | Record<string, any>
  ): Promise<WebhookVerificationResult> {
    const signature = headers['x-razorpay-signature'];
    if (!signature) {
      return { isValid: false };
    }

    const rawString = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const expectedSignature = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(rawString)
      .digest('hex');

    const isValid = crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(expectedSignature)
    );

    if (!isValid) {
      return { isValid: false };
    }

    const body = typeof payload === 'string' ? JSON.parse(payload) : payload;
    const paymentEntity = body.payload?.payment?.entity;
    const paymentLinkEntity = body.payload?.payment_link?.entity;

    return {
      isValid: true,
      event: {
        eventId: body.event_id || `evt_rzp_${Date.now()}`,
        eventType: body.event,
        paymentId: paymentEntity?.id || '',
        paymentLinkId: paymentLinkEntity?.id || paymentEntity?.notes?.paymentLinkId,
        amountPaise: BigInt(paymentEntity?.amount || 0),
        method: paymentEntity?.method || 'UPI',
        utr: paymentEntity?.acquirer_data?.rrn || paymentEntity?.acquirer_data?.upi_transaction_id,
        status: paymentEntity?.status === 'captured' ? 'SUCCESS' : 'FAILED',
      },
    };
  }
}
