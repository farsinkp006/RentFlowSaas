import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcrypt';
import { prisma } from '../../../../lib/db/prisma';
import { createSession } from '../../../../lib/auth/session';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawIdentifier = String(body.identifier ?? body.email ?? '').trim();
    const password = String(body.password ?? '');

    if (!rawIdentifier || !password) {
      return NextResponse.json({ error: 'Email or phone and password are required' }, { status: 400 });
    }

    const isEmail = rawIdentifier.includes('@');
    const digits = rawIdentifier.replace(/\D/g, '');
    const formattedPhone = rawIdentifier.startsWith('+')
      ? `+${digits}`
      : digits.length === 10
        ? `+91${digits}`
        : digits.length === 12 && digits.startsWith('91')
          ? `+${digits}`
          : rawIdentifier;

    const user = await prisma.user.findUnique({
      where: isEmail ? { email: rawIdentifier.toLowerCase() } : { phone: formattedPhone },
      include: {
        memberships: {
          include: { organization: true },
        },
      },
    });

    if (!user || !user.passwordHash) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const primaryMembership = user.memberships[0];

    const { token, expiresAt } = await createSession(
      {
        userId: user.id,
        role: primaryMembership?.role || 'OWNER',
        organizationId: primaryMembership?.organizationId,
        isTenant: false,
        phone: user.phone,
        email: user.email || undefined,
      },
      30, // 30 days for owners
      req.headers.get('user-agent') || undefined,
      req.headers.get('x-forwarded-for') || '127.0.0.1'
    );

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        organization: primaryMembership?.organization,
        role: primaryMembership?.role,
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
  } catch (error: any) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
