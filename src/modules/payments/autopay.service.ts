export interface VirtualAccountResult {
  virtualAccountId: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
}

export interface AutopayMandateResult {
  mandateId: string;
  status: 'ACTIVE' | 'PAUSED' | 'REVOKED';
  upiHandle?: string;
}

export interface IAutopayVirtualAccountProvider {
  createVirtualAccount(tenantName: string, tenantPhone: string): Promise<VirtualAccountResult>;
  createUpiMandate(leaseNumber: string, maxAmountPaise: bigint, customerPhone: string): Promise<AutopayMandateResult>;
}

/**
 * Provider-agnostic mock implementation for Razorpay Smart Collect Virtual Accounts
 * and UPI AutoPay recurring mandates. Ready to swap with live Razorpay APIs.
 */
export class MockAutopayVirtualAccountProvider implements IAutopayVirtualAccountProvider {
  async createVirtualAccount(_tenantName: string, tenantPhone: string): Promise<VirtualAccountResult> {
    const suffix = tenantPhone.replace(/\D/g, '').slice(-6) || String(Math.floor(100000 + Math.random() * 900000));
    return {
      virtualAccountId: `va_mock_${suffix}_${Date.now().toString().slice(-4)}`,
      accountNumber: `22233300${suffix}`,
      ifsc: 'YESB0CMSNOC',
      bankName: 'YES Bank (RentFlow Virtual Collect)',
    };
  }

  async createUpiMandate(
    leaseNumber: string,
    _maxAmountPaise: bigint,
    customerPhone: string
  ): Promise<AutopayMandateResult> {
    const cleanPhone = customerPhone.replace(/\D/g, '').slice(-10);
    return {
      mandateId: `mandate_upi_${leaseNumber.replace(/[^a-zA-Z0-9]/g, '')}_${Date.now().toString().slice(-4)}`,
      status: 'ACTIVE',
      upiHandle: `${cleanPhone}@okicici`,
    };
  }
}

export const autopayProvider: IAutopayVirtualAccountProvider = new MockAutopayVirtualAccountProvider();
