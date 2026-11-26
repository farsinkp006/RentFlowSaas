import { IPaymentGateway } from './payment.gateway';
import { MockPaymentGateway } from './mock.gateway';
import { RazorpayGateway } from './razorpay.gateway';

/**
 * Payment Gateway Factory:
 * Returns either MockPaymentGateway (default for local development & automated test simulator)
 * or RazorpayGateway when PAYMENT_GATEWAY_PROVIDER is set to "razorpay".
 */
export function getPaymentGateway(): IPaymentGateway {
  const provider = (process.env.PAYMENT_GATEWAY_PROVIDER || 'mock').toLowerCase();

  switch (provider) {
    case 'razorpay':
      return new RazorpayGateway();
    case 'mock':
    default:
      return new MockPaymentGateway();
  }
}
