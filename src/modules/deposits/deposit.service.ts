export interface DepositDeductionInput {
  type: 'DAMAGE_DEDUCTION' | 'UNPAID_RENT_DEDUCTION';
  amountPaise: bigint;
  description: string;
}

export interface DepositSettlementSummary {
  totalReceivedPaise: bigint;
  alreadyDeductedPaise: bigint;
  alreadyRefundedPaise: bigint;
  newDeductionsPaise: bigint;
  totalDeductedPaise: bigint;
  refundableBalancePaise: bigint;
  shortfallOwedByTenantPaise: bigint;
}

/**
 * Pure domain calculator for move-out deposit settlement.
 * Ensures deductions never silently exceed held funds; any excess becomes
 * a tenant shortfall payable on final move-out settlement.
 */
export function computeDepositSettlement(
  totalReceivedPaise: bigint,
  alreadyDeductedPaise: bigint,
  alreadyRefundedPaise: bigint,
  newDeductions: DepositDeductionInput[]
): DepositSettlementSummary {
  if (totalReceivedPaise < 0n || alreadyDeductedPaise < 0n || alreadyRefundedPaise < 0n) {
    throw new Error('Deposit balances cannot be negative');
  }

  let newDeductionsPaise = 0n;
  for (const d of newDeductions) {
    if (d.amountPaise < 0n) {
      throw new Error('Deduction amount cannot be negative');
    }
    newDeductionsPaise += d.amountPaise;
  }

  const totalDeductedPaise = alreadyDeductedPaise + newDeductionsPaise;
  const remainingPool = totalReceivedPaise - totalDeductedPaise - alreadyRefundedPaise;

  const refundableBalancePaise = remainingPool > 0n ? remainingPool : 0n;
  const shortfallOwedByTenantPaise = remainingPool < 0n ? -remainingPool : 0n;

  return {
    totalReceivedPaise,
    alreadyDeductedPaise,
    alreadyRefundedPaise,
    newDeductionsPaise,
    totalDeductedPaise,
    refundableBalancePaise,
    shortfallOwedByTenantPaise,
  };
}
