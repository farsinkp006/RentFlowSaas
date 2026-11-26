import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseRequestBody } from '@/lib/http/parse-body';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { action = 'impersonate', organizationId, reason = 'Customer support review', redirect_to } = data;

    if (action === 'exit') {
      const res = isFormSubmission
        ? NextResponse.redirect(new URL(redirect_to || '/admin', req.url), { status: 303 })
        : NextResponse.json({ success: true, impersonating: false });
      res.cookies.delete('rentflow_impersonate_org');
      return res;
    }

    if (!organizationId) {
      return NextResponse.json({ error: 'organizationId is required' }, { status: 400 });
    }

    const org = await prisma.organization.findUnique({ where: { id: organizationId } });
    if (!org) {
      return NextResponse.json({ error: 'Organization not found' }, { status: 404 });
    }

    await prisma.auditLog.create({
      data: {
        organizationId: org.id,
        action: 'IMPERSONATE',
        entityType: 'ORGANIZATION',
        entityId: org.id,
        reason,
        newValues: { impersonatedOrg: org.name },
      },
    });

    const res = isFormSubmission
      ? NextResponse.redirect(new URL(redirect_to || '/', req.url), { status: 303 })
      : NextResponse.json({ success: true, impersonatedOrganization: org.name });

    res.cookies.set('rentflow_impersonate_org', org.id, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 3600,
      path: '/',
    });

    return res;
  } catch (error: any) {
    console.error('Admin impersonate error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
