import { IPaymentGateway, CreatePaymentLinkParams, PaymentLinkResult, WebhookVerificationResult } from './payment.gateway';
import { getAppUrl } from '@/lib/config/app-url';

/**
 * In-memory registry for mock payments to allow dev simulation of webhooks.
 */
interface MockPaymentLinkEntry {
  paymentLinkId: string;
  invoiceId: string;
  invoiceNumber: string;
  amountPaise: bigint;
  customerName: string;
  customerPhone: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  createdAt: Date;
}

export const mockPaymentStore: Map<string, MockPaymentLinkEntry> = new Map();

export class MockPaymentGateway implements IPaymentGateway {
  providerName = 'MOCK';

  async createPaymentLink(params: CreatePaymentLinkParams): Promise<PaymentLinkResult> {
    const paymentLinkId = `plink_mock_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const paymentLinkUrl = `${getAppUrl()}/dev/mock-pay/${paymentLinkId}`;
    const amountRupees = (Number(params.amountPaise) / 100).toFixed(2);
    
    // Standard UPI Intent string
    const upiIntentString = `upi://pay?pa=greenview@icici&pn=GreenViewProperties&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(params.invoiceNumber)}`;

    mockPaymentStore.set(paymentLinkId, {
      paymentLinkId,
      invoiceId: params.invoiceId,
      invoiceNumber: params.invoiceNumber,
      amountPaise: params.amountPaise,
      customerName: params.customerName,
      customerPhone: params.customerPhone,
      status: 'PENDING',
      createdAt: new Date(),
    });

    return {
      paymentLinkId,
      paymentLinkUrl,
      qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(upiIntentString)}`,
      upiIntentString,
    };
  }

  async verifyWebhook(
    _headers: Record<string, string>,
    payload: string | Record<string, any>
  ): Promise<WebhookVerificationResult> {
    const data = typeof payload === 'string' ? JSON.parse(payload) : payload;

    return {
      isValid: true,
      event: {
        eventId: data.event_id || `evt_mock_${Date.now()}`,
        eventType: data.event_type || 'payment.captured',
        paymentId: data.payment_id || `pay_mock_${Date.now()}`,
        paymentLinkId: data.payment_link_id,
        amountPaise: BigInt(data.amount_paise || 0),
        method: data.method || 'UPI',
        utr: data.utr || `UPI/${Math.floor(100000000000 + Math.random() * 900000000000)}`,
        status: data.status === 'failed' ? 'FAILED' : 'SUCCESS',
      },
    };
  }
}

export const defaultPaymentGateway = new MockPaymentGateway();
