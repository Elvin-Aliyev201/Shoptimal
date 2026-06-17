import { Router } from 'express';
import { z } from 'zod';
import { prisma, OtpPurpose, UserType } from '@shoptimal/db-postgres';
import { DomainError } from '@shoptimal/shared-errors';
import { createOtp, verifyOtp } from '../lib/otp.js';
import { createMailer } from '../lib/mailer.js';
import { signToken } from '../lib/jwt.js';
import { env } from '../lib/env.js';

const mailer = createMailer(env);

const emailSchema = z.string().email().toLowerCase().trim();

const registerSchema = z.object({
  email: emailSchema,
  userType: z.nativeEnum(UserType),
});

const verifyRegisterSchema = z.object({
  email: emailSchema,
  code: z.string().length(6),
});

const loginSchema = z.object({
  email: emailSchema,
});

const verifyLoginSchema = verifyRegisterSchema;

const resendSchema = z.object({
  email: emailSchema,
  purpose: z.nativeEnum(OtpPurpose),
});

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

export const authRouter = Router();

authRouter.post(
  '/register',
  asyncRoute(async (req, res) => {
    const { email, userType } = registerSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing?.emailVerified) {
      throw new DomainError('email_taken', 'this email is already registered', 409);
    }

    const user =
      existing ??
      (await prisma.user.create({
        data: { email, userType, emailVerified: false },
      }));

    if (existing && existing.userType !== userType) {
      await prisma.user.update({ where: { id: existing.id }, data: { userType } });
    }

    const { code } = await createOtp({
      email,
      purpose: OtpPurpose.register,
      userId: user.id,
    });
    await mailer.sendOtp({ to: email, code, purpose: 'register' });

    res.json({ ok: true, message: 'OTP sent to email', email });
  }),
);

authRouter.post(
  '/verify-register',
  asyncRoute(async (req, res) => {
    const { email, code } = verifyRegisterSchema.parse(req.body);
    await verifyOtp({ email, purpose: OtpPurpose.register, code });

    const user = await prisma.user.update({
      where: { email },
      data: { emailVerified: true },
    });

    const token = signToken(
      { sub: user.id, email: user.email, userType: user.userType, companyId: user.companyId },
      env.JWT_SECRET,
      env.JWT_ACCESS_TTL,
    );

    res.json({
      ok: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        userType: user.userType,
        companyId: user.companyId,
      },
    });
  }),
);

authRouter.post(
  '/login',
  asyncRoute(async (req, res) => {
    const { email } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.emailVerified) {
      throw new DomainError('user_not_found', 'no verified account for this email', 404);
    }

    const { code } = await createOtp({
      email,
      purpose: OtpPurpose.login,
      userId: user.id,
    });
    await mailer.sendOtp({ to: email, code, purpose: 'login' });

    res.json({ ok: true, message: 'OTP sent to email', email });
  }),
);

authRouter.post(
  '/verify-login',
  asyncRoute(async (req, res) => {
    const { email, code } = verifyLoginSchema.parse(req.body);
    await verifyOtp({ email, purpose: OtpPurpose.login, code });

    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const token = signToken(
      { sub: user.id, email: user.email, userType: user.userType, companyId: user.companyId },
      env.JWT_SECRET,
      env.JWT_ACCESS_TTL,
    );

    res.json({
      ok: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        userType: user.userType,
        companyId: user.companyId,
      },
    });
  }),
);

authRouter.post(
  '/resend-otp',
  asyncRoute(async (req, res) => {
    const { email, purpose } = resendSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) throw new DomainError('user_not_found', 'no account for this email', 404);
    if (purpose === OtpPurpose.login && !user.emailVerified) {
      throw new DomainError('email_not_verified', 'finish registration first', 400);
    }

    const { code } = await createOtp({ email, purpose, userId: user.id });
    await mailer.sendOtp({ to: email, code, purpose });
    res.json({ ok: true, message: 'OTP re-sent', email });
  }),
);

authRouter.post('/logout', (_req, res) => res.status(204).end());
