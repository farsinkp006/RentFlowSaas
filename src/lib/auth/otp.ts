import crypto from 'crypto';
import { prisma } from '../db/prisma';

const OTP_EXPIRY_SECONDS = 300; // 5 minutes
const MAX_ATTEMPTS = 5;

/**
 * Generates a 6-digit numeric OTP, hashes it with SHA-256, and stores it with attempt limits.
 */
export async function generateAndStoreOtp(phone: string): Promise<{ otp: string; expiresAt: Date }> {
  // In development/test mode, static test numbers use standard OTP for easy automated login
  const otp = process.env.NODE_ENV === 'development' && phone.endsWith('12345') ? '123456' : String(Math.floor(100000 + Math.random() * 900000));
  const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
  
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_SECONDS * 1000);

  // Invalidate previous unconsumed OTPs for this phone
  await prisma.otpVerification.updateMany({
    where: { phone, consumed: false },
    data: { consumed: true },
  });

  await prisma.otpVerification.create({
    data: {
      phone,
      otpHash,
      expiresAt,
      maxAttempts: MAX_ATTEMPTS,
      attempts: 0,
      consumed: false,
    },
  });

  return { otp, expiresAt };
}

/**
 * Validates the submitted OTP against the stored hash, tracking attempt count.
 */
export async function verifyOtp(phone: string, submittedOtp: string): Promise<{ success: boolean; error?: string }> {
  const record = await prisma.otpVerification.findFirst({
    where: {
      phone,
      consumed: false,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    return { success: false, error: 'No active OTP found. Please request a new code.' };
  }

  if (record.expiresAt < new Date()) {
    await prisma.otpVerification.update({
      where: { id: record.id },
      data: { consumed: true },
    });
    return { success: false, error: 'OTP has expired. Please request a new code.' };
  }

  if (record.attempts >= record.maxAttempts) {
    await prisma.otpVerification.update({
      where: { id: record.id },
      data: { consumed: true },
    });
    return { success: false, error: 'Maximum attempts exceeded. Please request a new OTP.' };
  }

  const submittedHash = crypto.createHash('sha256').update(submittedOtp).digest('hex');

  if (submittedHash !== record.otpHash) {
    await prisma.otpVerification.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    return {
      success: false,
      error: `Incorrect OTP. ${record.maxAttempts - record.attempts - 1} attempts remaining.`,
    };
  }

  // Mark as consumed
  await prisma.otpVerification.update({
    where: { id: record.id },
    data: { consumed: true },
  });

  return { success: true };
}
