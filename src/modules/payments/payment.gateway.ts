export interface CreatePaymentLinkParams {
  invoiceId: string;
  invoiceNumber: string;
  amountPaise: bigint;
  description: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
}

export interface PaymentLinkResult {
  paymentLinkId: string;
  paymentLinkUrl: string;
  qrCodeUrl?: string;
  upiIntentString?: string;
}

export interface WebhookVerificationResult {
  isValid: boolean;
  event?: {
    eventId: string;
    eventType: string;
    paymentId: string;
    paymentLinkId?: string;
    amountPaise: bigint;
    method: string;
    utr?: string;
    status: 'SUCCESS' | 'FAILED';
  };
}

export interface IPaymentGateway {
  providerName: string;
  createPaymentLink(params: CreatePaymentLinkParams): Promise<PaymentLinkResult>;
  verifyWebhook(headers: Record<string, string>, rawBody: string | object): Promise<WebhookVerificationResult>;
}
