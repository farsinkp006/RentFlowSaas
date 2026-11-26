import { SignJWT, jwtVerify } from 'jose';
import crypto from 'crypto';
import { prisma } from '../db/prisma';
import { UserRole } from '@prisma/client';

const AUTH_SECRET = new TextEncoder().encode(
  process.env.AUTH_SECRET || 'fallback-secret-for-development-must-be-32-chars-long'
);

export interface SessionTokenPayload {
  userId: string;
  role: UserRole;
  organizationId?: string;
  isTenant: boolean;
  phone: string;
  email?: string;
}

/**
 * Generates an HTTP-only JWT and stores an active session hash in the database.
 */
export async function createSession(
  payload: SessionTokenPayload,
  expiryDays: number = 30,
  userAgent?: string,
  ipAddress?: string
): Promise<{ token: string; expiresAt: Date }> {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + expiryDays);

  const token = await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(AUTH_SECRET);

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  await prisma.session.create({
    data: {
      userId: payload.userId,
      tokenHash,
      userAgent: userAgent || 'Unknown',
      ipAddress: ipAddress || '127.0.0.1',
      expiresAt,
    },
  });

  return { token, expiresAt };
}

/**
 * Verifies a JWT token and verifies that the corresponding DB session exists and is unexpired.
 */
export async function verifySession(token: string): Promise<SessionTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, AUTH_SECRET);
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session || session.expiresAt < new Date()) {
      return null;
    }

    return payload as unknown as SessionTokenPayload;
  } catch {
    return null;
  }
}

/**
 * Invalidates a session in the database.
 */
export async function revokeSession(token: string): Promise<void> {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await prisma.session.deleteMany({
    where: { tokenHash },
  });
}
