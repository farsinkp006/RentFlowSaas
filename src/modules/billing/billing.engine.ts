import {
  GenerateInvoiceParams,
  GeneratedInvoiceResult,
  GeneratedLineItem,
  LateFeeRule,
  EscalationRule,
  MeterReadingInput,
} from './billing.types';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Calculates pro-rata rent for partial billing periods (e.g., mid-month move-in or move-out).
 * Uses exact days in the billing cycle.
 */
export function calculateProRataRent(
  baseRentPaise: bigint,
  cycleStart: Date,
  cycleEnd: Date,
  moveInDate?: Date,
  moveOutDate?: Date
): { amountPaise: bigint; activeDays: number; totalDays: number } {
  // Normalize date boundaries (ignoring time)
  const startUtc = Date.UTC(cycleStart.getUTCFullYear(), cycleStart.getUTCMonth(), cycleStart.getUTCDate());
  const endUtc = Date.UTC(cycleEnd.getUTCFullYear(), cycleEnd.getUTCMonth(), cycleEnd.getUTCDate());
  
  const totalDays = Math.floor((endUtc - startUtc) / MS_PER_DAY) + 1;
  if (totalDays <= 0) {
    throw new Error('Invalid billing cycle dates: cycleEnd must be on or after cycleStart');
  }

  const effectiveStartUtc = moveInDate
    ? Math.max(startUtc, Date.UTC(moveInDate.getUTCFullYear(), moveInDate.getUTCMonth(), moveInDate.getUTCDate()))
    : startUtc;

  const effectiveEndUtc = moveOutDate
    ? Math.min(endUtc, Date.UTC(moveOutDate.getUTCFullYear(), moveOutDate.getUTCMonth(), moveOutDate.getUTCDate()))
    : endUtc;

  if (effectiveStartUtc > effectiveEndUtc || effectiveStartUtc > endUtc || effectiveEndUtc < startUtc) {
    return { amountPaise: 0n, activeDays: 0, totalDays };
  }

  const activeDays = Math.floor((effectiveEndUtc - effectiveStartUtc) / MS_PER_DAY) + 1;

  if (activeDays >= totalDays) {
    return { amountPaise: baseRentPaise, activeDays: totalDays, totalDays };
  }

  // Integer math: (baseRentPaise * activeDays) / totalDays
  const amountPaise = (baseRentPaise * BigInt(activeDays)) / BigInt(totalDays);
  return { amountPaise, activeDays, totalDays };
}

/**
 * Calculates escalated rent based on lease start date and escalation intervals (e.g. 5% every 11 months).
 * Compounding integer calculation using basis points (1% = 100 bps).
 */
export function calculateEscalatedRent(
  baseRentPaise: bigint,
  rule: EscalationRule | undefined,
  leaseStartDate: Date,
  cycleStartDate: Date
): { rentPaise: bigint; periodsApplied: number } {
  if (!rule || rule.escalationPercentage <= 0 || rule.escalationPeriodMonths <= 0) {
    return { rentPaise: baseRentPaise, periodsApplied: 0 };
  }

  const startYear = leaseStartDate.getUTCFullYear();
  const startMonth = leaseStartDate.getUTCMonth();
  const cycleYear = cycleStartDate.getUTCFullYear();
  const cycleMonth = cycleStartDate.getUTCMonth();

  const totalMonthsDiff = (cycleYear - startYear) * 12 + (cycleMonth - startMonth);
  if (totalMonthsDiff < rule.escalationPeriodMonths) {
    return { rentPaise: baseRentPaise, periodsApplied: 0 };
  }

  const periodsApplied = Math.floor(totalMonthsDiff / rule.escalationPeriodMonths);
  
  let currentRent = baseRentPaise;
  // Escalation percentage in basis points (5.00% -> 500 bps)
  const multiplierBps = BigInt(Math.round(rule.escalationPercentage * 100));

  for (let i = 0; i < periodsApplied; i++) {
    // currentRent = currentRent + (currentRent * multiplierBps) / 10000
    const increment = (currentRent * multiplierBps) / 10000n;
    currentRent += increment;
  }

  return { rentPaise: currentRent, periodsApplied };
}

/**
 * Evaluates late fees based on due date, evaluation date, and configured rule.
 * Applies grace period and optional maximum fee cap.
 */
export function calculateLateFee(
  dueAmountPaise: bigint,
  dueDate: Date,
  evaluationDate: Date,
  rule: LateFeeRule | undefined
): { feePaise: bigint; daysOverdue: number; isWithinGracePeriod: boolean } {
  if (!rule || dueAmountPaise <= 0n) {
    return { feePaise: 0n, daysOverdue: 0, isWithinGracePeriod: true };
  }

  const dueUtc = Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate());
  const evalUtc = Date.UTC(evaluationDate.getUTCFullYear(), evaluationDate.getUTCMonth(), evaluationDate.getUTCDate());

  if (evalUtc <= dueUtc) {
    return { feePaise: 0n, daysOverdue: 0, isWithinGracePeriod: true };
  }

  const daysOverdue = Math.floor((evalUtc - dueUtc) / MS_PER_DAY);
  const graceDays = rule.graceDays || 0;

  if (daysOverdue <= graceDays) {
    return { feePaise: 0n, daysOverdue, isWithinGracePeriod: true };
  }

  let feePaise = 0n;
  const chargeableDays = daysOverdue - graceDays;

  switch (rule.type) {
    case 'FLAT':
      feePaise = rule.amountPaise;
      break;
    case 'PERCENTAGE':
      // amountPaise treated as basis points (e.g. 500 = 5%)
      feePaise = (dueAmountPaise * rule.amountPaise) / 10000n;
      break;
    case 'PER_DAY':
      feePaise = rule.amountPaise * BigInt(chargeableDays);
      break;
  }

  if (rule.capPaise && rule.capPaise > 0n && feePaise > rule.capPaise) {
    feePaise = rule.capPaise;
  }

  return { feePaise, daysOverdue, isWithinGracePeriod: false };
}

/**
 * Calculates utility charges for metered items (electricity, water, etc.).
 */
export function calculateUtilityCharges(
  readings: MeterReadingInput[] = []
): GeneratedLineItem[] {
  return readings.map((reading) => {
    // Quantity units as decimal, multiplied with rate
    const unitsFixed = Math.round(reading.unitsConsumed * 1000);
    const amountPaise = (BigInt(unitsFixed) * reading.ratePerUnitPaise) / 1000n;

    const itemType =
      reading.utilityType === 'ELECTRICITY'
        ? 'ELECTRICITY'
        : reading.utilityType === 'WATER'
        ? 'WATER'
        : reading.utilityType === 'GAS'
        ? 'GAS'
        : 'ADJUSTMENT';

    return {
      itemType,
      description:
        reading.description ||
        `${reading.utilityType} charges (${reading.unitsConsumed} units @ ₹${(
          Number(reading.ratePerUnitPaise) / 100
        ).toFixed(2)}/unit)`,
      quantity: reading.unitsConsumed,
      unitRatePaise: reading.ratePerUnitPaise,
      amountPaise,
      gstRatePercent: 0,
      gstAmountPaise: 0n,
      totalPaise: amountPaise,
    };
  });
}

/**
 * Core Idempotent Invoice Generation Engine.
 * Computes all line items, applies GST (if commercial/applicable), and generates balanced totals in paise.
 */
export function generateInvoiceData(
  params: GenerateInvoiceParams,
  currentDate: Date = new Date()
): GeneratedInvoiceResult {
  const lineItems: GeneratedLineItem[] = [];

  // 1. Calculate Escalated Base Rent
  const { rentPaise: escalatedBaseRent } = calculateEscalatedRent(
    params.baseRentPaise,
    params.escalationRule,
    params.leaseStartDate,
    params.billingCycleStart
  );

  // 2. Calculate Pro-Rata Rent
  const { amountPaise: activeRentPaise, activeDays, totalDays } = calculateProRataRent(
    escalatedBaseRent,
    params.billingCycleStart,
    params.billingCycleEnd,
    params.tenantMoveInDate,
    params.tenantMoveOutDate
  );

  const isProRata = activeDays < totalDays;
  const rentDescription = isProRata
    ? `Base Rent (${activeDays}/${totalDays} days pro-rata)`
    : 'Monthly Base Rent';

  const gstRate = params.isGstApplicable ? (params.gstRatePercent ?? 18.0) : 0;
  const gstBps = BigInt(Math.round(gstRate * 100));

  const rentGstAmountPaise = params.isGstApplicable
    ? (activeRentPaise * gstBps) / 10000n
    : 0n;

  lineItems.push({
    itemType: 'BASE_RENT',
    description: rentDescription,
    quantity: isProRata ? Number((activeDays / totalDays).toFixed(3)) : 1.0,
    unitRatePaise: escalatedBaseRent,
    amountPaise: activeRentPaise,
    gstRatePercent: gstRate,
    gstAmountPaise: rentGstAmountPaise,
    totalPaise: activeRentPaise + rentGstAmountPaise,
  });

  // 3. Maintenance / CAM Charges
  if (params.maintenanceAmountPaise && params.maintenanceAmountPaise > 0n) {
    const maintAmount = isProRata
      ? (params.maintenanceAmountPaise * BigInt(activeDays)) / BigInt(totalDays)
      : params.maintenanceAmountPaise;

    const maintGstAmount = params.isGstApplicable
      ? (maintAmount * gstBps) / 10000n
      : 0n;

    lineItems.push({
      itemType: 'MAINTENANCE_CAM',
      description: isProRata
        ? `Common Area Maintenance (${activeDays}/${totalDays} days pro-rata)`
        : 'Common Area Maintenance (CAM)',
      quantity: 1.0,
      unitRatePaise: params.maintenanceAmountPaise,
      amountPaise: maintAmount,
      gstRatePercent: gstRate,
      gstAmountPaise: maintGstAmount,
      totalPaise: maintAmount + maintGstAmount,
    });
  }

  // 4. Utility Meter Readings
  if (params.meterReadings && params.meterReadings.length > 0) {
    const utilityItems = calculateUtilityCharges(params.meterReadings);
    lineItems.push(...utilityItems);
  }

  // 5. Late Fee Evaluation (if evaluating existing or past-due invoice)
  let lateFeePaise = 0n;
  if (params.lateFeeRule) {
    const baseDuePaise = lineItems.reduce((acc, item) => acc + item.totalPaise, 0n);
    const { feePaise } = calculateLateFee(baseDuePaise, params.dueDate, currentDate, params.lateFeeRule);
    if (feePaise > 0n) {
      lateFeePaise = feePaise;
      lineItems.push({
        itemType: 'LATE_FEE',
        description: 'Late payment fee',
        quantity: 1.0,
        unitRatePaise: feePaise,
        amountPaise: feePaise,
        gstRatePercent: 0,
        gstAmountPaise: 0n,
        totalPaise: feePaise,
      });
    }
  }

  // Aggregates
  const subtotalPaise = lineItems.reduce((acc, item) => acc + item.amountPaise, 0n);
  const taxPaise = lineItems.reduce((acc, item) => acc + item.gstAmountPaise, 0n);
  const discountPaise = 0n;
  const totalAmountPaise = subtotalPaise + taxPaise;

  // Apply advance credit if available
  let paidAmountPaise = 0n;
  if (params.advanceCreditToApplyPaise && params.advanceCreditToApplyPaise > 0n) {
    paidAmountPaise =
      params.advanceCreditToApplyPaise >= totalAmountPaise
        ? totalAmountPaise
        : params.advanceCreditToApplyPaise;
  }

  const balanceAmountPaise = totalAmountPaise - paidAmountPaise;

  return {
    organizationId: params.organizationId,
    leaseId: params.leaseId,
    tenantId: params.tenantId,
    invoiceNumber: params.invoiceNumber,
    issueDate: params.billingCycleStart,
    dueDate: params.dueDate,
    billingCycleStart: params.billingCycleStart,
    billingCycleEnd: params.billingCycleEnd,
    subtotalPaise,
    taxPaise,
    lateFeePaise,
    discountPaise,
    totalAmountPaise,
    paidAmountPaise,
    balanceAmountPaise,
    lineItems,
  };
}
