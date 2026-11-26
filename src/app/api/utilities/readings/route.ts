import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';
import { parseRequestBody } from '../../../../lib/http/parse-body';
import { UtilityType } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { action, organizationId, propertyId, unitId, utilityType = 'ELECTRICITY', redirect_to } = data;

    if (!organizationId) {
      return NextResponse.json({ error: 'organizationId is required' }, { status: 400 });
    }

    if (action === 'set_rate') {
      const ratePerUnitPaise = BigInt(Math.round(Number(data.ratePerUnitRupees || 0) * 100));
      if (ratePerUnitPaise <= 0n) {
        return NextResponse.json({ error: 'Positive rate per unit is required' }, { status: 400 });
      }

      await prisma.utilityRate.create({
        data: {
          organizationId,
          propertyId: propertyId || null,
          utilityType: utilityType as UtilityType,
          ratePerUnitPaise,
          effectiveFrom: new Date(),
        },
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/utilities'}?saved=rate`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'record_reading') {
      const prev = Number(data.previousReading || 0);
      const curr = Number(data.currentReading || 0);
      const ratePaise = BigInt(Math.round(Number(data.ratePerUnitRupees || 0) * 100));

      if (!unitId || curr < prev || ratePaise <= 0n) {
        return NextResponse.json(
          { error: 'unitId, currentReading >= previousReading, and positive rate are required' },
          { status: 400 }
        );
      }

      const consumed = Number((curr - prev).toFixed(3));
      const totalAmountPaise = (BigInt(Math.round(consumed * 1000)) * ratePaise) / 1000n;

      await prisma.meterReading.create({
        data: {
          organizationId,
          unitId,
          utilityType: utilityType as UtilityType,
          readingDate: data.readingDate ? new Date(data.readingDate) : new Date(),
          previousReading: prev,
          currentReading: curr,
          unitsConsumed: consumed,
          ratePerUnitPaise: ratePaise,
          totalAmountPaise,
          isBilled: false,
        },
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/utilities'}?saved=reading`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true, totalAmountPaise: totalAmountPaise.toString() });
    }

    if (action === 'bill_reading') {
      const readingId = data.readingId as string;
      const reading = await prisma.meterReading.findUnique({
        where: { id: readingId },
        include: { unit: true },
      });

      if (!reading || reading.isBilled) {
        return NextResponse.json({ error: 'Unbilled meter reading not found' }, { status: 404 });
      }

      // Attach to unit's latest open invoice
      const activeLease = await prisma.lease.findFirst({
        where: { unitId: reading.unitId, status: 'ACTIVE' },
      });

      const openInvoice = activeLease
        ? await prisma.invoice.findFirst({
            where: {
              leaseId: activeLease.id,
              status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
            },
            orderBy: { dueDate: 'desc' },
          })
        : null;

      if (!openInvoice) {
        if (isFormSubmission) {
          return NextResponse.redirect(new URL(`${redirect_to || '/utilities'}?error=no_open_invoice`, req.url), { status: 303 });
        }
        return NextResponse.json({ error: 'No open invoice found for this unit to attach utility charge' }, { status: 400 });
      }

      const itemType =
        reading.utilityType === 'ELECTRICITY'
          ? 'ELECTRICITY'
          : reading.utilityType === 'WATER'
          ? 'WATER'
          : reading.utilityType === 'GAS'
          ? 'GAS'
          : 'ADJUSTMENT';

      await prisma.$transaction(async (tx) => {
        await tx.invoiceLineItem.create({
          data: {
            invoiceId: openInvoice.id,
            itemType,
            description: `${reading.utilityType} Meter (${reading.unitsConsumed} units @ ₹${(Number(reading.ratePerUnitPaise) / 100).toFixed(2)}/unit)`,
            quantity: reading.unitsConsumed,
            unitRatePaise: reading.ratePerUnitPaise,
            amountPaise: reading.totalAmountPaise,
            gstRatePercent: 0,
            gstAmountPaise: 0n,
            totalPaise: reading.totalAmountPaise,
          },
        });

        await tx.invoice.update({
          where: { id: openInvoice.id },
          data: {
            subtotalPaise: { increment: reading.totalAmountPaise },
            totalAmountPaise: { increment: reading.totalAmountPaise },
            balanceAmountPaise: { increment: reading.totalAmountPaise },
          },
        });

        await tx.meterReading.update({
          where: { id: reading.id },
          data: { isBilled: true },
        });
      });

      if (isFormSubmission) {
        return NextResponse.redirect(
          new URL(`${redirect_to || '/utilities'}?billed=${openInvoice.invoiceNumber}`, req.url),
          { status: 303 }
        );
      }
      return NextResponse.json({ success: true, invoiceNumber: openInvoice.invoiceNumber });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Utility reading error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
