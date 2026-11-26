import { prisma } from '../../lib/db/prisma';
import { calculateLateFee } from '../../modules/billing/billing.engine';

/**
 * Daily worker evaluating overdue invoices and attaching late fee line items once grace periods elapse.
 */
export async function runDailyLateFeeJob(currentDate: Date = new Date()) {
  console.log('[LATE FEE WORKER] Evaluating overdue invoices for late fees...');

  const overdueInvoices = await prisma.invoice.findMany({
    where: {
      status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
      dueDate: { lt: currentDate },
      balanceAmountPaise: { gt: 0n },
    },
    include: {
      lease: true,
      lineItems: true,
    },
  });

  for (const inv of overdueInvoices) {
    // Check if late fee has already been added to this invoice
    const hasLateFee = inv.lineItems.some((item) => item.itemType === 'LATE_FEE');
    if (hasLateFee) continue;

    const lateFeeRule = {
      type: inv.lease.lateFeeType as any,
      amountPaise: inv.lease.lateFeeAmountPaise,
      graceDays: inv.lease.lateFeeGraceDays,
      capPaise: inv.lease.lateFeeCapPaise,
    };

    const { feePaise, isWithinGracePeriod } = calculateLateFee(
      inv.balanceAmountPaise,
      inv.dueDate,
      currentDate,
      lateFeeRule
    );

    if (isWithinGracePeriod || feePaise <= 0n) {
      continue;
    }

    console.log(`[LATE FEE WORKER] Applying late fee of ₹${Number(feePaise)/100} to invoice ${inv.invoiceNumber}`);

    await prisma.$transaction(async (tx) => {
      await tx.invoiceLineItem.create({
        data: {
          invoiceId: inv.id,
          itemType: 'LATE_FEE',
          description: `Late payment fee (Exceeded ${inv.lease.lateFeeGraceDays}-day grace period)`,
          quantity: 1.0,
          unitRatePaise: feePaise,
          amountPaise: feePaise,
          gstRatePercent: 0,
          gstAmountPaise: 0n,
          totalPaise: feePaise,
        },
      });

      await tx.invoice.update({
        where: { id: inv.id },
        data: {
          lateFeePaise: { increment: feePaise },
          totalAmountPaise: { increment: feePaise },
          balanceAmountPaise: { increment: feePaise },
          status: 'OVERDUE',
        },
      });
    });
  }
}
