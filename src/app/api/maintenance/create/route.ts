import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/db/prisma';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const tenantId = formData.get('tenantId') as string;
    const unitId = formData.get('unitId') as string;
    const organizationId = formData.get('organizationId') as string;
    const category = formData.get('category') as string;
    const description = formData.get('description') as string;

    if (!tenantId || !unitId || !category || !description) {
      return NextResponse.json({ error: 'Missing required ticket fields' }, { status: 400 });
    }

    const ticketNumber = `TKT-${Math.floor(100 + Math.random() * 900)}`;

    await prisma.maintenanceRequest.create({
      data: {
        organizationId,
        unitId,
        tenantId,
        ticketNumber,
        title: `${category} Repair Request`,
        category,
        description,
        priority: 'MEDIUM',
        status: 'OPEN',
      },
    });

    // Redirect back to tenant portal with success
    return NextResponse.redirect(new URL('/portal', req.url), { status: 303 });
  } catch (error: any) {
    console.error('Maintenance ticket error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
