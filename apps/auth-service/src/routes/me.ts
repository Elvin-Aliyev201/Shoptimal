import { Router } from 'express';
import { z } from 'zod';
import { prisma, UserType, Prisma } from '@shoptimal/db-postgres';
import { DomainError, NotFoundError } from '@shoptimal/shared-errors';
import { requireAuth, requireUserType } from '../middleware/auth.js';
import { signToken } from '../lib/jwt.js';
import { env } from '../lib/env.js';

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

async function uniqueSlug(base: string): Promise<string> {
  let slug = base || 'company';
  let i = 0;
  while (await prisma.company.findUnique({ where: { slug } })) {
    i += 1;
    slug = `${base}-${i}`;
  }
  return slug;
}

const updateContactSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  phone: z.string().min(3).max(32).optional(),
});

const addressSchema = z.object({
  name: z.string().min(1).max(120),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

const createCompanySchema = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().min(3).max(32),
  address: addressSchema,
});

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.sub },
      include: { company: { include: { addresses: true } } },
    });
    if (!user) throw new NotFoundError('user');
    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      userType: user.userType,
      role: user.role,
      emailVerified: user.emailVerified,
      companyId: user.companyId,
      company: user.company,
      createdAt: user.createdAt,
    });
  }),
);

meRouter.patch(
  '/contact',
  requireUserType(UserType.user),
  asyncRoute(async (req, res) => {
    const data = updateContactSchema.parse(req.body);
    if (!data.name && !data.phone) {
      throw new DomainError('empty_update', 'provide at least one field', 400);
    }
    const updated = await prisma.user.update({
      where: { id: req.user!.sub },
      data,
    });
    res.json({
      id: updated.id,
      email: updated.email,
      name: updated.name,
      phone: updated.phone,
      userType: updated.userType,
    });
  }),
);

meRouter.post(
  '/company',
  requireUserType(UserType.company),
  asyncRoute(async (req, res) => {
    if (req.user!.companyId) {
      throw new DomainError('company_exists', 'user already owns a company', 409);
    }
    const { name, phone, address } = createCompanySchema.parse(req.body);
    const slug = await uniqueSlug(slugify(name));

    const company = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const created = await tx.company.create({
        data: {
          name,
          phone,
          slug,
          addresses: { create: [address] },
        },
        include: { addresses: true },
      });
      await tx.user.update({
        where: { id: req.user!.sub },
        data: { companyId: created.id, role: 'owner' },
      });
      return created;
    });

    const token = signToken(
      {
        sub: req.user!.sub,
        email: req.user!.email,
        userType: req.user!.userType,
        companyId: company.id,
      },
      env.JWT_SECRET,
      env.JWT_ACCESS_TTL,
    );

    res.status(201).json({ ok: true, token, company });
  }),
);

meRouter.post(
  '/company/addresses',
  requireUserType(UserType.company),
  asyncRoute(async (req, res) => {
    if (!req.user!.companyId) {
      throw new DomainError('no_company', 'create a company first', 400);
    }
    const data = addressSchema.parse(req.body);
    const created = await prisma.companyAddress.create({
      data: { ...data, companyId: req.user!.companyId },
    });
    res.status(201).json(created);
  }),
);
