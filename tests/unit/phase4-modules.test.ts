import { describe, it, expect } from 'vitest';
import { calculateSubscriptionBillPaise, canAddUnit, SAAS_PLANS } from '../../src/modules/saas/plan.service';
import { MockAutopayVirtualAccountProvider } from '../../src/modules/payments/autopay.service';
import { t, normalizeLocale } from '../../src/lib/i18n/translations';

describe('Phase 4 SaaS, AutoPay & i18n Unit Tests', () => {
  describe('1. SaaS Plan Pricing & Unit Limits', () => {
    it('should compute monthly per-unit subscription bill with 18% GST in paise', () => {
      const starter = SAAS_PLANS.find((p) => p.name === 'STARTER')!;
      // 6 units * ₹49/unit = ₹294 (29400 paise); 18% GST = ₹52.92 (5292 paise); total = 34692 paise
      const bill = calculateSubscriptionBillPaise(starter.pricePerUnitMonthlyPaise, 6, 18);

      expect(bill.subtotalPaise).toBe(29400n);
      expect(bill.gstPaise).toBe(5292n);
      expect(bill.totalPaise).toBe(34692n);
    });

    it('should enforce FREE plan 5-unit limit and allow upgrades', () => {
      expect(canAddUnit(4, 5)).toEqual({ allowed: true, remaining: 1 });
      expect(canAddUnit(5, 5)).toEqual({ allowed: false, remaining: 0 });
      expect(canAddUnit(6, 25)).toEqual({ allowed: true, remaining: 19 });
    });
  });

  describe('2. Virtual Account & UPI AutoPay Provider', () => {
    it('should provision deterministic Indian Virtual Account and UPI AutoPay mandate', async () => {
      const provider = new MockAutopayVirtualAccountProvider();
      const va = await provider.createVirtualAccount('Arun Kumar', '+919847012345');
      expect(va.ifsc).toBe('YESB0CMSNOC');
      expect(va.accountNumber).toContain('012345');

      const mandate = await provider.createUpiMandate('GVP-LSE-2026-001', 2350000n, '+919847012345');
      expect(mandate.status).toBe('ACTIVE');
      expect(mandate.upiHandle).toBe('9847012345@okicici');
    });
  });

  describe('3. Multi-Language i18n Dictionary (en-IN / ml-IN / hi-IN)', () => {
    it('should resolve English, Malayalam, and Hindi labels with safe fallback', () => {
      expect(t('en-IN', 'payNowUpi')).toContain('UPI');
      expect(t('ml-IN', 'payNowUpi')).toContain('അടയ്ക്കുക');
      expect(t('hi-IN', 'payNowUpi')).toContain('भुगतान');
      expect(normalizeLocale('fr-FR')).toBe('en-IN');
    });
  });
});
