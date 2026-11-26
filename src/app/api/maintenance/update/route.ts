import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { MaintenanceStatus } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const {
      ticketId,
      status,
      assignedToName,
      assignedToPhone,
      actualCostRupees,
      chargedToTenant,
      redirect_to,
    } = data;

    if (!ticketId || !status) {
      return NextResponse.json({ error: 'ticketId and status are required' }, { status: 400 });
    }

    const ticket = await prisma.maintenanceRequest.findUnique({
      where: { id: ticketId },
      include: { unit: true },
    });

    if (!ticket) {
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    }

    const actualCostPaise = actualCostRupees
      ? BigInt(Math.round(Number(actualCostRupees) * 100))
      : ticket.actualCostPaise;
    const shouldChargeTenant =
      chargedToTenant === true || chargedToTenant === 'on' || chargedToTenant === 'true';

    await prisma.$transaction(async (tx) => {
      await tx.maintenanceRequest.update({
        where: { id: ticket.id },
        data: {
          status: status as MaintenanceStatus,
          assignedToName: assignedToName || ticket.assignedToName,
          assignedToPhone: assignedToPhone || ticket.assignedToPhone,
          actualCostPaise,
          chargedToTenant: shouldChargeTenant,
          resolvedAt: status === 'RESOLVED' ? new Date() : ticket.resolvedAt,
        },
      });

      // If resolved and charged to tenant, attach adjustment to tenant's latest open invoice
      if (status === 'RESOLVED' && shouldChargeTenant && !ticket.chargedToTenant && actualCostPaise > 0n) {
        const openInvoice = await tx.invoice.findFirst({
          where: {
            organizationId: ticket.organizationId,
            tenantId: ticket.tenantId,
            status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
          },
          orderBy: { dueDate: 'desc' },
        });

        if (openInvoice) {
          await tx.invoiceLineItem.create({
            data: {
              invoiceId: openInvoice.id,
              itemType: 'ADJUSTMENT',
              description: `Maintenance Charge (${ticket.ticketNumber}: ${ticket.category})`,
              quantity: 1,
              unitRatePaise: actualCostPaise,
              amountPaise: actualCostPaise,
              gstRatePercent: 0,
              gstAmountPaise: 0n,
              totalPaise: actualCostPaise,
            },
          });

          await tx.invoice.update({
            where: { id: openInvoice.id },
            data: {
              subtotalPaise: { increment: actualCostPaise },
              totalAmountPaise: { increment: actualCostPaise },
              balanceAmountPaise: { increment: actualCostPaise },
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          organizationId: ticket.organizationId,
          action: 'STATUS_CHANGE',
          entityType: 'MAINTENANCE_REQUEST',
          entityId: ticket.id,
          newValues: { status, actualCostPaise: actualCostPaise.toString(), chargedToTenant: shouldChargeTenant },
        },
      });
    });

    if (isFormSubmission) {
      return NextResponse.redirect(new URL(`${redirect_to || '/maintenance'}?updated=true`, req.url), { status: 303 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Maintenance update error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
