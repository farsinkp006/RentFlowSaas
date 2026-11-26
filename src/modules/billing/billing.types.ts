export type LateFeeType = 'FLAT' | 'PERCENTAGE' | 'PER_DAY';

export interface LateFeeRule {
  type: LateFeeType;
  amountPaise: bigint; // Flat paise, or basis points (e.g. 500 = 5.00%), or per-day paise
  graceDays: number;
  capPaise?: bigint;
}

export interface EscalationRule {
  escalationPercentage: number; // e.g. 5.0 (meaning 5%)
  escalationPeriodMonths: number; // e.g. 11
}

export interface MeterReadingInput {
  id?: string;
  utilityType: 'ELECTRICITY' | 'WATER' | 'GAS' | 'OTHER';
  unitsConsumed: number;
  ratePerUnitPaise: bigint;
  description?: string;
}

export interface GenerateInvoiceParams {
  organizationId: string;
  leaseId: string;
  tenantId: string;
  invoiceNumber: string;
  leaseStartDate: Date;
  billingCycleStart: Date;
  billingCycleEnd: Date;
  dueDate: Date;
  baseRentPaise: bigint;
  maintenanceAmountPaise?: bigint;
  escalationRule?: EscalationRule;
  lateFeeRule?: LateFeeRule;
  meterReadings?: MeterReadingInput[];
  isGstApplicable?: boolean;
  gstRatePercent?: number; // e.g. 18.0
  tenantMoveInDate?: Date;
  tenantMoveOutDate?: Date;
  advanceCreditToApplyPaise?: bigint;
}

export interface GeneratedLineItem {
  itemType:
    | 'BASE_RENT'
    | 'MAINTENANCE_CAM'
    | 'ELECTRICITY'
    | 'WATER'
    | 'GAS'
    | 'PARKING'
    | 'LATE_FEE'
    | 'ADJUSTMENT'
    | 'DISCOUNT';
  description: string;
  quantity: number;
  unitRatePaise: bigint;
  amountPaise: bigint;
  gstRatePercent: number;
  gstAmountPaise: bigint;
  totalPaise: bigint;
}

export interface GeneratedInvoiceResult {
  organizationId: string;
  leaseId: string;
  tenantId: string;
  invoiceNumber: string;
  issueDate: Date;
  dueDate: Date;
  billingCycleStart: Date;
  billingCycleEnd: Date;
  subtotalPaise: bigint;
  taxPaise: bigint;
  lateFeePaise: bigint;
  discountPaise: bigint;
  totalAmountPaise: bigint;
  paidAmountPaise: bigint;
  balanceAmountPaise: bigint;
  lineItems: GeneratedLineItem[];
}
