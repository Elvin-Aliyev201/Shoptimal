import crypto from 'node:crypto';
import { prisma, type OtpPurpose, type OtpCode } from '@shoptimal/db-postgres';
import { DomainError } from '@shoptimal/shared-errors';

const CODE_LENGTH = 6;
const TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export function generateCode(): string {
  const n = crypto.randomInt(0, 10 ** CODE_LENGTH);
  return n.toString().padStart(CODE_LENGTH, '0');
}

export function hashCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

export async function createOtp(params: {
  email: string;
  purpose: OtpPurpose;
  userId?: string | null;
}): Promise<{ code: string; record: OtpCode }> {
  const code = generateCode();
  const codeHash = hashCode(code);
  const expiresAt = new Date(Date.now() + TTL_MINUTES * 60_000);

  await prisma.otpCode.updateMany({
    where: {
      email: params.email,
      purpose: params.purpose,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { consumedAt: new Date() },
  });

  const record = await prisma.otpCode.create({
    data: {
      email: params.email,
      userId: params.userId ?? null,
      codeHash,
      purpose: params.purpose,
      expiresAt,
    },
  });

  return { code, record };
}

export async function verifyOtp(params: {
  email: string;
  purpose: OtpPurpose;
  code: string;
}): Promise<OtpCode> {
  const record = await prisma.otpCode.findFirst({
    where: {
      email: params.email,
      purpose: params.purpose,
      consumedAt: null,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) throw new DomainError('otp_not_found', 'no active OTP for this email', 400);
  if (record.expiresAt.getTime() < Date.now()) {
    throw new DomainError('otp_expired', 'OTP expired, request a new one', 400);
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    throw new DomainError('otp_too_many_attempts', 'too many attempts, request a new code', 429);
  }

  const submittedHash = hashCode(params.code);
  if (submittedHash !== record.codeHash) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    throw new DomainError('otp_invalid', 'invalid OTP code', 400);
  }

  return prisma.otpCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });
}

export const OTP_CONFIG = { CODE_LENGTH, TTL_MINUTES, MAX_ATTEMPTS };
