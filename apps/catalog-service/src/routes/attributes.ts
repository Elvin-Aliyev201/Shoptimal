import { Router } from 'express';
import { z } from 'zod';
import { prisma, AttributeType } from '@shoptimal/db-postgres';
import { requireCompany } from '@shoptimal/shared-auth';
import { DomainError, NotFoundError } from '@shoptimal/shared-errors';

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

const createSchema = z.object({
  key: z.string().min(1).max(48).regex(/^[a-z][a-z0-9_]*$/, 'lowercase letters, digits, underscores only'),
  label: z.string().min(1).max(120),
  type: z.nativeEnum(AttributeType),
  unit: z.string().max(16).optional().nullable(),
  options: z.array(z.string().min(1).max(120)).default([]),
});

const updateSchema = createSchema.partial();

export const attributesRouter = Router();

attributesRouter.use(requireCompany());

attributesRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const items = await prisma.attribute.findMany({
      where: { companyId: req.user!.companyId! },
      orderBy: { label: 'asc' },
    });
    res.json({ items });
  }),
);

attributesRouter.post(
  '/',
  asyncRoute(async (req, res) => {
    const data = createSchema.parse(req.body);
    if (data.type === AttributeType.enum && data.options.length === 0) {
      throw new DomainError('enum_needs_options', 'enum type requires at least one option', 400);
    }
    const existing = await prisma.attribute.findUnique({
      where: { companyId_key: { companyId: req.user!.companyId!, key: data.key } },
    });
    if (existing) throw new DomainError('key_taken', 'attribute key already exists', 409);

    const created = await prisma.attribute.create({
      data: {
        companyId: req.user!.companyId!,
        key: data.key,
        label: data.label,
        type: data.type,
        unit: data.unit ?? null,
        options: data.options,
      },
    });
    res.status(201).json(created);
  }),
);

attributesRouter.patch(
  '/:id',
  asyncRoute(async (req, res) => {
    const existing = await prisma.attribute.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.companyId !== req.user!.companyId) throw new NotFoundError('attribute');
    const data = updateSchema.parse(req.body);

    const updated = await prisma.attribute.update({
      where: { id: req.params.id },
      data: {
        ...(data.label !== undefined ? { label: data.label } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.unit !== undefined ? { unit: data.unit ?? null } : {}),
        ...(data.options !== undefined ? { options: data.options } : {}),
        // intentionally do NOT update key — that would break ES mappings + ProductAttribute refs by key
      },
    });
    res.json(updated);
  }),
);

attributesRouter.delete(
  '/:id',
  asyncRoute(async (req, res) => {
    const existing = await prisma.attribute.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.companyId !== req.user!.companyId) throw new NotFoundError('attribute');
    await prisma.attribute.delete({ where: { id: req.params.id } });
    res.status(204).end();
  }),
);
