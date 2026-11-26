import { NextRequest, NextResponse } from 'next/server';
import { generateAndStoreOtp, verifyOtp } from '../../../../lib/auth/otp';
import { prisma } from '../../../../lib/db/prisma';
import { createSession } from '../../../../lib/auth/session';
import { mockNotificationProvider } from '../../../../modules/notifications/mock.provider';
import { NotificationChannel, NotificationTrigger, UserRole } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { action, phone, otp } = await req.json();

    if (!phone) {
      return NextResponse.json({ error: 'Phone number is required' }, { status: 400 });
    }

    // Standardize phone format
    const formattedPhone = phone.startsWith('+91') ? phone : `+91${phone.replace(/\D/g, '')}`;

    if (action === 'send') {
      const { otp: generatedOtp, expiresAt } = await generateAndStoreOtp(formattedPhone);

      // Check if tenant exists, else fallback to first active organization for notification logging
      const tenant = await prisma.tenant.findFirst({
        where: { phone: formattedPhone },
      });
      const fallbackOrg = tenant ? null : await prisma.organization.findFirst({ select: { id: true } });
      const logOrgId = tenant?.organizationId || fallbackOrg?.id;

      if (logOrgId) {
        await mockNotificationProvider.send({
          organizationId: logOrgId,
          tenantId: tenant?.id,
          channel: NotificationChannel.WHATSAPP,
          trigger: NotificationTrigger.WELCOME_ONBOARDING,
          recipient: formattedPhone,
          messageBody: `Your RentFlow login verification code is: ${generatedOtp}. Valid for 5 minutes. Do not share with anyone.`,
        });
      }

      const isMockMode = process.env.NODE_ENV === 'development' || process.env.NOTIFICATION_PROVIDER === 'mock';
      return NextResponse.json({
        success: true,
        message: 'OTP sent successfully to your WhatsApp and SMS.',
        expiresAt,
        devOtp: isMockMode ? generatedOtp : undefined,
      });
    }

    if (action === 'verify') {
      if (!otp) {
        return NextResponse.json({ error: 'OTP is required' }, { status: 400 });
      }

      const result = await verifyOtp(formattedPhone, otp);
      if (!result.success) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }

      // Find or create tenant profile
      let user = await prisma.user.findUnique({
        where: { phone: formattedPhone },
      });

      const tenant = await prisma.tenant.findFirst({
        where: { phone: formattedPhone },
      });

      if (!user) {
        user = await prisma.user.create({
          data: {
            name: tenant?.fullName || 'Tenant User',
            phone: formattedPhone,
            isPhoneVerified: true,
          },
        });
      }

      // Link tenant profile to user if not linked
      if (tenant && !tenant.userId) {
        await prisma.tenant.update({
          where: { id: tenant.id },
          data: { userId: user.id },
        });
      }

      const { token, expiresAt } = await createSession(
        {
          userId: user.id,
          role: UserRole.TENANT,
          organizationId: tenant?.organizationId,
          isTenant: true,
          phone: formattedPhone,
          email: user.email || undefined,
        },
        7, // 7 days for tenants
        req.headers.get('user-agent') || undefined,
        req.headers.get('x-forwarded-for') || '127.0.0.1'
      );

      const response = NextResponse.json({
        success: true,
        user: {
          id: user.id,
          name: user.name,
          phone: user.phone,
          role: 'TENANT',
          tenantId: tenant?.id,
        },
      });

      response.cookies.set('rentflow_session', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        expires: expiresAt,
        path: '/',
      });

      return response;
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('OTP error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
