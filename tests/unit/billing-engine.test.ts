import { describe, it, expect } from 'vitest';
import {
  calculateProRataRent,
  calculateEscalatedRent,
  calculateLateFee,
  calculateUtilityCharges,
  generateInvoiceData,
} from '../../src/modules/billing/billing.engine';
import { allocatePaymentFIFO } from '../../src/modules/payments/reconciliation.service';

describe('RentFlow Billing Engine Unit Tests', () => {
  describe('1. Pro-Rata Rent Calculations', () => {
    it('should charge 100% of base rent when tenant is active for the full billing cycle', () => {
      const cycleStart = new Date('2026-04-01');
      const cycleEnd = new Date('2026-04-30'); // 30 days
      const baseRentPaise = 2500000n; // ₹25,000.00

      const result = calculateProRataRent(baseRentPaise, cycleStart, cycleEnd);

      expect(result.amountPaise).toBe(2500000n);
      expect(result.activeDays).toBe(30);
      expect(result.totalDays).toBe(30);
    });

    it('should correctly calculate pro-rata rent for mid-month move-in (April 16 to April 30 = 15 days out of 30)', () => {
      const cycleStart = new Date('2026-04-01');
      const cycleEnd = new Date('2026-04-30');
      const moveInDate = new Date('2026-04-16');
      const baseRentPaise = 3000000n; // ₹30,000.00

      const result = calculateProRataRent(baseRentPaise, cycleStart, cycleEnd, moveInDate);

      // 15 days active out of 30 days = 50%
      expect(result.activeDays).toBe(15);
      expect(result.totalDays).toBe(30);
      expect(result.amountPaise).toBe(1500000n); // ₹15,000.00
    });

    it('should correctly calculate pro-rata rent for mid-month move-out (January 1 to January 10 = 10 days out of 31)', () => {
      const cycleStart = new Date('2026-01-01');
      const cycleEnd = new Date('2026-01-31');
      const moveOutDate = new Date('2026-01-10');
      const baseRentPaise = 3100000n; // ₹31,000.00 (₹1,000 per day)

      const result = calculateProRataRent(baseRentPaise, cycleStart, cycleEnd, undefined, moveOutDate);

      expect(result.activeDays).toBe(10);
      expect(result.totalDays).toBe(31);
      // (3100000 * 10) / 31 = 1000000n (₹10,000.00)
      expect(result.amountPaise).toBe(1000000n);
    });

    it('should correctly handle February in leap years (29 days) vs non-leap years (28 days)', () => {
      const baseRentPaise = 2900000n;

      // Leap year: February 2028 (29 days)
      const leapStart = new Date('2028-02-01');
      const leapEnd = new Date('2028-02-29');
      const leapMoveIn = new Date('2028-02-16'); // 14 days active (16 to 29)
      const leapResult = calculateProRataRent(baseRentPaise, leapStart, leapEnd, leapMoveIn);

      expect(leapResult.totalDays).toBe(29);
      expect(leapResult.activeDays).toBe(14);
      expect(leapResult.amountPaise).toBe((2900000n * 14n) / 29n); // 1400000n

      // Non-leap year: February 2027 (28 days)
      const nonLeapStart = new Date('2027-02-01');
      const nonLeapEnd = new Date('2027-02-28');
      const nonLeapMoveIn = new Date('2027-02-15'); // 14 days active (15 to 28)
      const nonLeapResult = calculateProRataRent(2800000n, nonLeapStart, nonLeapEnd, nonLeapMoveIn);

      expect(nonLeapResult.totalDays).toBe(28);
      expect(nonLeapResult.activeDays).toBe(14);
      expect(nonLeapResult.amountPaise).toBe(1400000n);
    });
  });

  describe('2. Rent Escalation Rules', () => {
    it('should maintain initial base rent before the escalation period is reached', () => {
      const leaseStart = new Date('2026-01-01');
      const cycleStart = new Date('2026-10-01'); // Month 10 (less than 11 months)
      const baseRentPaise = 2000000n; // ₹20,000.00
      const rule = { escalationPercentage: 5.0, escalationPeriodMonths: 11 };

      const result = calculateEscalatedRent(baseRentPaise, rule, leaseStart, cycleStart);

      expect(result.periodsApplied).toBe(0);
      expect(result.rentPaise).toBe(2000000n);
    });

    it('should apply 5% escalation on Month 12 (1st escalation interval after 11 months)', () => {
      const leaseStart = new Date('2026-01-01');
      const cycleStart = new Date('2026-12-01'); // Month 12 (11 months completed)
      const baseRentPaise = 2000000n; // ₹20,000.00
      const rule = { escalationPercentage: 5.0, escalationPeriodMonths: 11 };

      const result = calculateEscalatedRent(baseRentPaise, rule, leaseStart, cycleStart);

      expect(result.periodsApplied).toBe(1);
      // ₹20,000 + 5% = ₹21,000.00 = 2100000n
      expect(result.rentPaise).toBe(2100000n);
    });

    it('should compound rent on Month 23 (2nd escalation interval after 22 months)', () => {
      const leaseStart = new Date('2026-01-01');
      const cycleStart = new Date('2027-11-01'); // Month 23 (22 months completed)
      const baseRentPaise = 2000000n; // ₹20,000.00
      const rule = { escalationPercentage: 5.0, escalationPeriodMonths: 11 };

      const result = calculateEscalatedRent(baseRentPaise, rule, leaseStart, cycleStart);

      expect(result.periodsApplied).toBe(2);
      // Period 1: ₹21,000.00 (2100000n)
      // Period 2: 2100000 + (2100000 * 500) / 10000 = 2100000 + 105000 = 2205000n (₹22,050.00)
      expect(result.rentPaise).toBe(2205000n);
    });
  });

  describe('3. Late Fee Rules', () => {
    const baseDuePaise = 1500000n; // ₹15,000.00
    const dueDate = new Date('2026-05-05');

    it('should not charge late fees when evaluated within the grace period (e.g., 5 days)', () => {
      const evalDate = new Date('2026-05-09'); // 4 days after due date
      const rule = { type: 'FLAT' as const, amountPaise: 50000n, graceDays: 5 };

      const result = calculateLateFee(baseDuePaise, dueDate, evalDate, rule);

      expect(result.isWithinGracePeriod).toBe(true);
      expect(result.feePaise).toBe(0n);
    });

    it('should apply FLAT late fee immediately once grace period is exceeded', () => {
      const evalDate = new Date('2026-05-12'); // 7 days after due date (grace is 5)
      const rule = { type: 'FLAT' as const, amountPaise: 50000n, graceDays: 5 }; // ₹500.00 flat

      const result = calculateLateFee(baseDuePaise, dueDate, evalDate, rule);

      expect(result.isWithinGracePeriod).toBe(false);
      expect(result.daysOverdue).toBe(7);
      expect(result.feePaise).toBe(50000n); // ₹500.00
    });

    it('should apply PER_DAY late fee for days overdue beyond grace period', () => {
      const evalDate = new Date('2026-05-15'); // 10 days overdue
      // ₹100 per day (10000n), 5 days grace -> 5 chargeable days
      const rule = { type: 'PER_DAY' as const, amountPaise: 10000n, graceDays: 5 };

      const result = calculateLateFee(baseDuePaise, dueDate, evalDate, rule);

      expect(result.daysOverdue).toBe(10);
      expect(result.feePaise).toBe(50000n); // 5 days * ₹100 = ₹500 (50000n)
    });

    it('should enforce late fee cap if computed fee exceeds maximum cap', () => {
      const evalDate = new Date('2026-06-05'); // 31 days overdue
      // ₹100 per day with cap of ₹1,000 (100000n)
      const rule = {
        type: 'PER_DAY' as const,
        amountPaise: 10000n,
        graceDays: 5,
        capPaise: 100000n,
      };

      const result = calculateLateFee(baseDuePaise, dueDate, evalDate, rule);

      // Uncapped would be 26 days * 10000 = 260000n, capped at 100000n
      expect(result.feePaise).toBe(100000n);
    });

    it('should apply PERCENTAGE late fee based on basis points', () => {
      const evalDate = new Date('2026-05-12'); // Exceeded grace period
      // 5% late fee (500 basis points) on ₹15,000 = ₹750 (75000n)
      const rule = { type: 'PERCENTAGE' as const, amountPaise: 500n, graceDays: 5 };

      const result = calculateLateFee(baseDuePaise, dueDate, evalDate, rule);

      expect(result.feePaise).toBe(75000n); // ₹750.00
    });
  });

  describe('4. Utility Billing Calculations', () => {
    it('should compute metered electricity charges accurately in paise', () => {
      const readings = [
        {
          utilityType: 'ELECTRICITY' as const,
          unitsConsumed: 124.5,
          ratePerUnitPaise: 950n, // ₹9.50 per unit
        },
        {
          utilityType: 'WATER' as const,
          unitsConsumed: 15.0,
          ratePerUnitPaise: 4000n, // ₹40.00 per unit
        },
      ];

      const lineItems = calculateUtilityCharges(readings);

      expect(lineItems).toHaveLength(2);
      // Electricity: 124.5 * 950 = 118,275 paise = ₹1,182.75
      expect(lineItems[0].amountPaise).toBe(118275n);
      expect(lineItems[0].totalPaise).toBe(118275n);

      // Water: 15.0 * 4000 = 60,000 paise = ₹600.00
      expect(lineItems[1].amountPaise).toBe(60000n);
    });
  });

  describe('5. FIFO Payment Allocation & Overpayment Credits', () => {
    const olderInvoice = {
      id: 'inv_1',
      invoiceNumber: 'INV-1001',
      dueDate: new Date('2026-03-05'),
      totalAmountPaise: 2000000n, // ₹20,000
      paidAmountPaise: 0n,
      balanceAmountPaise: 2000000n,
    };

    const newerInvoice = {
      id: 'inv_2',
      invoiceNumber: 'INV-1002',
      dueDate: new Date('2026-04-05'),
      totalAmountPaise: 2000000n, // ₹20,000
      paidAmountPaise: 0n,
      balanceAmountPaise: 2000000n,
    };

    it('should allocate partial payment strictly to the oldest invoice first', () => {
      const partialPaymentPaise = 1500000n; // ₹15,000 against ₹40,000 total dues

      const result = allocatePaymentFIFO(partialPaymentPaise, [olderInvoice, newerInvoice]);

      expect(result.totalAllocatedPaise).toBe(1500000n);
      expect(result.surplusAdvanceBalancePaise).toBe(0n);
      expect(result.allocations).toHaveLength(1);
      expect(result.allocations[0].invoiceId).toBe('inv_1');
      expect(result.allocations[0].allocatedAmountPaise).toBe(1500000n);
      expect(result.allocations[0].newBalanceAmountPaise).toBe(500000n);
      expect(result.allocations[0].isFullyPaid).toBe(false);
      expect(result.allocations[0].status).toBe('PARTIALLY_PAID');
    });

    it('should fully settle older invoice and allocate remaining funds to newer invoice', () => {
      const paymentPaise = 2500000n; // ₹25,000 against ₹20,000 + ₹20,000

      const result = allocatePaymentFIFO(paymentPaise, [olderInvoice, newerInvoice]);

      expect(result.totalAllocatedPaise).toBe(2500000n);
      expect(result.surplusAdvanceBalancePaise).toBe(0n);
      expect(result.allocations).toHaveLength(2);

      // 1st invoice fully paid
      expect(result.allocations[0].invoiceId).toBe('inv_1');
      expect(result.allocations[0].allocatedAmountPaise).toBe(2000000n);
      expect(result.allocations[0].newBalanceAmountPaise).toBe(0n);
      expect(result.allocations[0].isFullyPaid).toBe(true);

      // 2nd invoice partially paid
      expect(result.allocations[1].invoiceId).toBe('inv_2');
      expect(result.allocations[1].allocatedAmountPaise).toBe(500000n);
      expect(result.allocations[1].newBalanceAmountPaise).toBe(1500000n);
      expect(result.allocations[1].isFullyPaid).toBe(false);
    });

    it('should store surplus funds as advance credit when payment exceeds all outstanding invoices', () => {
      const overpaymentPaise = 5000000n; // ₹50,000 against ₹40,000 total dues

      const result = allocatePaymentFIFO(overpaymentPaise, [olderInvoice, newerInvoice]);

      expect(result.totalAllocatedPaise).toBe(4000000n);
      // Remainder: ₹10,000.00 (1000000n) in advance balance
      expect(result.surplusAdvanceBalancePaise).toBe(1000000n);
      expect(result.allocations[0].isFullyPaid).toBe(true);
      expect(result.allocations[1].isFullyPaid).toBe(true);
    });
  });

  describe('6. End-to-End Invoice Generation with Commercial GST', () => {
    it('should generate an invoice with escalated rent, CAM, electricity, and 18% GST', () => {
      const invoiceData = generateInvoiceData({
        organizationId: 'org_123',
        leaseId: 'lse_456',
        tenantId: 'tnt_789',
        invoiceNumber: 'INV-1001',
        leaseStartDate: new Date('2025-01-01'),
        billingCycleStart: new Date('2026-01-01'), // Month 13 -> 1 interval of 5% applied
        billingCycleEnd: new Date('2026-01-31'),
        dueDate: new Date('2026-01-05'),
        baseRentPaise: 5000000n, // ₹50,000 initial -> ₹52,500 after 5%
        maintenanceAmountPaise: 500000n, // ₹5,000
        escalationRule: { escalationPercentage: 5.0, escalationPeriodMonths: 11 },
        isGstApplicable: true,
        gstRatePercent: 18.0,
        meterReadings: [
          {
            utilityType: 'ELECTRICITY',
            unitsConsumed: 200,
            ratePerUnitPaise: 1000n, // ₹10/unit = ₹2,000
          },
        ],
      });

      // Escalated rent: 5000000 + 5% = 5250000n (₹52,500)
      // Rent GST: 18% of 5250000 = 945000n (₹9,450)
      // CAM: 500000n (₹5,000)
      // CAM GST: 18% of 500000 = 90000n (₹900)
      // Electricity: 200000n (₹2,000)
      // Subtotal: 5250000 + 500000 + 200000 = 5950000n (₹59,500)
      // Tax: 945000 + 90000 = 1035000n (₹10,350)
      // Total: 5950000 + 1035000 = 6985000n (₹69,850)

      expect(invoiceData.subtotalPaise).toBe(5950000n);
      expect(invoiceData.taxPaise).toBe(1035000n);
      expect(invoiceData.totalAmountPaise).toBe(6985000n);
      expect(invoiceData.balanceAmountPaise).toBe(6985000n);
      expect(invoiceData.lineItems).toHaveLength(3);
    });
  });
});
