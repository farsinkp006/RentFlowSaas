export interface OutstandingInvoiceInput {
  id: string;
  invoiceNumber: string;
  dueDate: Date;
  totalAmountPaise: bigint;
  paidAmountPaise: bigint;
  balanceAmountPaise: bigint;
}

export interface InvoiceAllocationResult {
  invoiceId: string;
  invoiceNumber: string;
  allocatedAmountPaise: bigint;
  newPaidAmountPaise: bigint;
  newBalanceAmountPaise: bigint;
  isFullyPaid: boolean;
  status: 'PAID' | 'PARTIALLY_PAID';
}

export interface FifoAllocationResult {
  totalFundsAvailablePaise: bigint;
  totalAllocatedPaise: bigint;
  surplusAdvanceBalancePaise: bigint;
  allocations: InvoiceAllocationResult[];
}

/**
 * Allocates payment funds to outstanding invoices on a strict FIFO (First-In, First-Out) basis.
 * Settle the oldest overdue invoices first.
 * Any excess over the total dues is preserved as an advance credit balance.
 */
export function allocatePaymentFIFO(
  paymentAmountPaise: bigint,
  outstandingInvoices: OutstandingInvoiceInput[],
  existingAdvanceBalancePaise: bigint = 0n
): FifoAllocationResult {
  if (paymentAmountPaise < 0n) {
    throw new Error('Payment amount cannot be negative');
  }

  // Sort invoices by dueDate ascending (oldest first)
  const sortedInvoices = [...outstandingInvoices].sort(
    (a, b) => a.dueDate.getTime() - b.dueDate.getTime()
  );

  let fundsAvailable = paymentAmountPaise + existingAdvanceBalancePaise;
  let totalAllocated = 0n;
  const allocations: InvoiceAllocationResult[] = [];

  for (const inv of sortedInvoices) {
    if (fundsAvailable <= 0n) {
      break;
    }

    if (inv.balanceAmountPaise <= 0n) {
      continue;
    }

    const allocation =
      fundsAvailable >= inv.balanceAmountPaise
        ? inv.balanceAmountPaise
        : fundsAvailable;

    const newPaidAmount = inv.paidAmountPaise + allocation;
    const newBalanceAmount = inv.balanceAmountPaise - allocation;
    const isFullyPaid = newBalanceAmount === 0n;

    allocations.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      allocatedAmountPaise: allocation,
      newPaidAmountPaise: newPaidAmount,
      newBalanceAmountPaise: newBalanceAmount,
      isFullyPaid,
      status: isFullyPaid ? 'PAID' : 'PARTIALLY_PAID',
    });

    fundsAvailable -= allocation;
    totalAllocated += allocation;
  }

  return {
    totalFundsAvailablePaise: paymentAmountPaise + existingAdvanceBalancePaise,
    totalAllocatedPaise: totalAllocated,
    surplusAdvanceBalancePaise: fundsAvailable,
    allocations,
  };
}
