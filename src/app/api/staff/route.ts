import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseRequestBody } from '@/lib/http/parse-body';
import { UserRole } from '@prisma/client';
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS } from '@/lib/rbac/permissions';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { action, organizationId, redirect_to } = data;

    if (!organizationId) {
      return NextResponse.json({ error: 'organizationId is required' }, { status: 400 });
    }

    if (action === 'invite') {
      const name = (data.name as string)?.trim();
      const rawPhone = (data.phone as string)?.trim();
      const email = (data.email as string)?.trim() || null;
      const role = ((data.role as string) || 'STAFF') as UserRole;

      if (!name || !rawPhone) {
        return NextResponse.json({ error: 'Name and phone are required' }, { status: 400 });
      }

      const phone = rawPhone.startsWith('+91')
        ? rawPhone
        : `+91${rawPhone.replace(/\D/g, '')}`;

      const defaultPerms = DEFAULT_ROLE_PERMISSIONS[role] || DEFAULT_ROLE_PERMISSIONS.STAFF;

      await prisma.$transaction(async (tx) => {
        let user = await tx.user.findUnique({ where: { phone } });
        if (!user) {
          user = await tx.user.create({
            data: {
              name,
              phone,
              email,
            },
          });
        }

        const member = await tx.organizationMember.upsert({
          where: {
            organizationId_userId: { organizationId, userId: user.id },
          },
          update: {
            role,
            status: 'ACTIVE',
          },
          create: {
            organizationId,
            userId: user.id,
            role,
            customPermissions: defaultPerms,
            status: 'ACTIVE',
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            action: 'CREATE',
            entityType: 'ORGANIZATION_MEMBER',
            entityId: member.id,
            newValues: { name, phone, role },
          },
        });
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/staff'}?invited=true`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'update_permissions') {
      const memberId = data.memberId as string;
      const member = await prisma.organizationMember.findUnique({ where: { id: memberId } });
      if (!member || member.organizationId !== organizationId) {
        return NextResponse.json({ error: 'Member not found' }, { status: 404 });
      }

      if (member.role === 'OWNER') {
        if (isFormSubmission) {
          return NextResponse.redirect(new URL(`${redirect_to || '/staff'}?error=owner_locked`, req.url), { status: 303 });
        }
        return NextResponse.json({ error: 'Owner permissions cannot be restricted' }, { status: 400 });
      }

      const updatedPermissions: Record<string, boolean> = {};
      for (const perm of ALL_PERMISSIONS) {
        const val = data[`perm_${perm.key}`];
        updatedPermissions[perm.key] = val === true || val === 'on' || val === 'true';
      }

      await prisma.$transaction(async (tx) => {
        await tx.organizationMember.update({
          where: { id: member.id },
          data: {
            role: (data.role as UserRole) || member.role,
            customPermissions: updatedPermissions,
          },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            action: 'UPDATE',
            entityType: 'ORGANIZATION_MEMBER',
            entityId: member.id,
            oldValues: member.customPermissions || {},
            newValues: updatedPermissions,
          },
        });
      });

      if (isFormSubmission) {
        return NextResponse.redirect(new URL(`${redirect_to || '/staff'}?updated=true`, req.url), { status: 303 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Staff API error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
