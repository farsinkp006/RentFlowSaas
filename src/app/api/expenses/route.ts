import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseRequestBody } from '@/lib/http/parse-body';
import { ExpenseCategory } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const {
      organizationId,
      propertyId,
      unitId,
      category = 'OTHER',
      amountRupees,
      expenseDate,
      vendorName,
      vendorPhone,
      isRecurring,
      notes,
      redirect_to,
    } = data;

    const amountPaise = BigInt(Math.round(Number(amountRupees || 0) * 100));
    if (!organizationId || !propertyId || amountPaise <= 0n) {
      return NextResponse.json({ error: 'organizationId, propertyId, and positive amount are required' }, { status: 400 });
    }

    const expense = await prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: {
          organizationId,
          propertyId,
          unitId: unitId || null,
          category: category as ExpenseCategory,
          amountPaise,
          expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
          vendorName: vendorName || null,
          vendorPhone: vendorPhone || null,
          isRecurring: isRecurring === true || isRecurring === 'on' || isRecurring === 'true',
          notes: notes || null,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          action: 'CREATE',
          entityType: 'EXPENSE',
          entityId: created.id,
          newValues: { category, amountPaise: amountPaise.toString(), vendorName },
        },
      });

      return created;
    });

    if (isFormSubmission) {
      return NextResponse.redirect(new URL(`${redirect_to || '/expenses'}?added=true`, req.url), { status: 303 });
    }

    return NextResponse.json({ success: true, expenseId: expense.id });
  } catch (error: any) {
    console.error('Expense create error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
