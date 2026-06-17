import { Router } from 'express';
import { z } from 'zod';
import { prisma, Prisma } from '@shoptimal/db-postgres';
import { requireCompany } from '@shoptimal/shared-auth';
import { DomainError, NotFoundError } from '@shoptimal/shared-errors';
import { indexProduct } from '../lib/es.js';
import { variantPriceCurrencySchema } from '../validation/currency.js';

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

const variantCreateSchema = z.object({
  sku: z.string().min(1).max(64),
  priceAmount: z.number().int().nonnegative(),
  priceCurrency: variantPriceCurrencySchema,
  stock: z.number().int().nonnegative().default(0),
  options: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  isActive: z.boolean().default(true),
  position: z.number().int().min(0).max(9999).default(0),
});

const variantUpdateSchema = variantCreateSchema.partial();

const variantImageSchema = z.object({
  url: z.string().url(),
  key: z.string().min(1).max(256),
  altText: z.string().max(200).nullable().optional(),
  position: z.number().int().min(0).max(999).optional(),
});

async function loadOwnedProduct(productId: string, companyId: string) {
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || product.companyId !== companyId) throw new NotFoundError('product');
  return product;
}

function ensureOptionsMatchAxes(options: Record<string, unknown>, variationAxes: string[]) {
  for (const k of Object.keys(options)) {
    if (!variationAxes.includes(k)) {
      throw new DomainError(
        'bad_option_key',
        `variant option "${k}" is not a variation axis of this product (allowed: ${variationAxes.join(', ') || 'none'})`,
        400,
      );
    }
  }
  for (const axis of variationAxes) {
    if (options[axis] === undefined) {
      throw new DomainError(
        'missing_option',
        `variant options must include axis "${axis}"`,
        400,
      );
    }
  }
}

async function recomputeRepresentativePrice(productId: string): Promise<void> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { hasVariants: true, priceAmount: true },
  });
  if (!product || !product.hasVariants) return;
  const min = await prisma.productVariant.aggregate({
    where: { productId, isActive: true },
    _min: { priceAmount: true },
  });
  if (min._min.priceAmount != null && min._min.priceAmount !== product.priceAmount) {
    await prisma.product.update({
      where: { id: productId },
      data: { priceAmount: min._min.priceAmount },
    });
  }
}

export const variantsRouter = Router();

variantsRouter.use(requireCompany());

variantsRouter.get(
  '/:id/variants',
  asyncRoute(async (req, res) => {
    const product = await loadOwnedProduct(req.params.id, req.user!.companyId!);
    const items = await prisma.productVariant.findMany({
      where: { productId: product.id },
      include: { images: true },
      orderBy: { position: 'asc' },
    });
    res.json({ items });
  }),
);

variantsRouter.post(
  '/:id/variants',
  asyncRoute(async (req, res) => {
    const product = await loadOwnedProduct(req.params.id, req.user!.companyId!);
    const data = variantCreateSchema.parse(req.body);
    ensureOptionsMatchAxes(data.options, product.variationAxes);

    const created = await prisma.productVariant.create({
      data: {
        productId: product.id,
        sku: data.sku,
        priceAmount: data.priceAmount,
        priceCurrency: data.priceCurrency,
        stock: data.stock,
        options: data.options as Prisma.InputJsonValue,
        isActive: data.isActive,
        position: data.position,
      },
    });
    await recomputeRepresentativePrice(product.id);
    await indexProduct(product.id);
    res.status(201).json(created);
  }),
);

variantsRouter.patch(
  '/:id/variants/:variantId',
  asyncRoute(async (req, res) => {
    const product = await loadOwnedProduct(req.params.id, req.user!.companyId!);
    const variant = await prisma.productVariant.findUnique({
      where: { id: req.params.variantId },
    });
    if (!variant || variant.productId !== product.id) throw new NotFoundError('variant');
    const data = variantUpdateSchema.parse(req.body);
    if (data.options) ensureOptionsMatchAxes(data.options, product.variationAxes);

    const updated = await prisma.productVariant.update({
      where: { id: req.params.variantId },
      data: {
        ...(data.sku !== undefined ? { sku: data.sku } : {}),
        ...(data.priceAmount !== undefined ? { priceAmount: data.priceAmount } : {}),
        ...(data.priceCurrency !== undefined ? { priceCurrency: data.priceCurrency } : {}),
        ...(data.stock !== undefined ? { stock: data.stock } : {}),
        ...(data.options !== undefined ? { options: data.options as Prisma.InputJsonValue } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(data.position !== undefined ? { position: data.position } : {}),
      },
    });
    await recomputeRepresentativePrice(product.id);
    await indexProduct(product.id);
    res.json(updated);
  }),
);

variantsRouter.delete(
  '/:id/variants/:variantId',
  asyncRoute(async (req, res) => {
    const product = await loadOwnedProduct(req.params.id, req.user!.companyId!);
    const variant = await prisma.productVariant.findUnique({
      where: { id: req.params.variantId },
    });
    if (!variant || variant.productId !== product.id) throw new NotFoundError('variant');
    await prisma.productVariant.delete({ where: { id: req.params.variantId } });
    await recomputeRepresentativePrice(product.id);
    await indexProduct(product.id);
    res.status(204).end();
  }),
);

// ───────── Variant images ─────────

variantsRouter.post(
  '/:id/variants/:variantId/images',
  asyncRoute(async (req, res) => {
    const product = await loadOwnedProduct(req.params.id, req.user!.companyId!);
    const variant = await prisma.productVariant.findUnique({
      where: { id: req.params.variantId },
    });
    if (!variant || variant.productId !== product.id) throw new NotFoundError('variant');
    const data = variantImageSchema.parse(req.body);
    const count = await prisma.variantImage.count({ where: { variantId: variant.id } });
    const img = await prisma.variantImage.create({
      data: {
        variantId: variant.id,
        url: data.url,
        key: data.key,
        altText: data.altText ?? null,
        position: data.position ?? count,
      },
    });
    res.status(201).json(img);
  }),
);

variantsRouter.delete(
  '/:id/variants/:variantId/images/:imageId',
  asyncRoute(async (req, res) => {
    const product = await loadOwnedProduct(req.params.id, req.user!.companyId!);
    const variant = await prisma.productVariant.findUnique({
      where: { id: req.params.variantId },
    });
    if (!variant || variant.productId !== product.id) throw new NotFoundError('variant');
    const img = await prisma.variantImage.findUnique({ where: { id: req.params.imageId } });
    if (!img || img.variantId !== variant.id) throw new NotFoundError('image');
    await prisma.variantImage.delete({ where: { id: req.params.imageId } });
    res.status(204).end();
  }),
);
