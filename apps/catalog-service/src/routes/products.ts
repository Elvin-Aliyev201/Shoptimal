import { Router } from 'express';
import { z } from 'zod';
import { prisma, Prisma, AttributeType } from '@shoptimal/db-postgres';
import { requireCompany } from '@shoptimal/shared-auth';
import { DomainError, NotFoundError } from '@shoptimal/shared-errors';
import { slugify } from '../lib/slug.js';
import { collectProductAttributeDefs } from '../lib/category-tree.js';
import { indexProduct, removeProduct } from '../lib/es.js';
import { productPriceCurrencySchema } from '../validation/currency.js';

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

const productAttributeInputSchema = z.object({
  attributeId: z.string().uuid(),
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
});

const productCreateSchema = z.object({
  sku: z.string().min(1).max(64),
  slug: z.string().min(1).max(96).optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(8000).default(''),
  brand: z.string().max(80).nullable().optional(),
  priceAmount: z.number().int().nonnegative(),
  priceCurrency: productPriceCurrencySchema,
  stock: z.number().int().nonnegative().default(0),
  hasVariants: z.boolean().default(false),
  variationAxes: z.array(z.string().min(1).max(48)).default([]),
  isActive: z.boolean().default(true),
  categoryIds: z.array(z.string().uuid()).default([]),
  productAttributes: z.array(productAttributeInputSchema).default([]),
});

const productUpdateSchema = productCreateSchema.partial();

const imageAttachSchema = z.object({
  url: z.string().url(),
  key: z.string().min(1).max(256),
  altText: z.string().max(200).nullable().optional(),
  isPrimary: z.boolean().optional(),
  position: z.number().int().min(0).max(999).optional(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
});

const listQuerySchema = z.object({
  q: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  brand: z.string().optional(),
  isActive: z
    .union([z.literal('true'), z.literal('false')])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

async function recomputeRepresentativePrice(productId: string): Promise<void> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { hasVariants: true, priceAmount: true, priceCurrency: true },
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

/** Validate productAttribute values against attribute definitions of the product's categories. */
async function validateProductAttributes(
  categoryIds: string[],
  inputs: Array<{ attributeId: string; value: unknown }>,
  companyId: string,
): Promise<Array<{ attributeId: string; valueString: string | null; valueNumber: number | null; valueBool: boolean | null }>> {
  const defs = await collectProductAttributeDefs(categoryIds);
  const defByAttrId = new Map(defs.map((d) => [d.attribute.id, d]));

  // Required check
  const inputByAttrId = new Map(inputs.map((i) => [i.attributeId, i]));
  for (const def of defs) {
    if (def.isRequired && !inputByAttrId.has(def.attribute.id)) {
      throw new DomainError(
        'missing_required_attribute',
        `attribute "${def.attribute.key}" is required by category`,
        400,
      );
    }
  }

  const out: Array<{ attributeId: string; valueString: string | null; valueNumber: number | null; valueBool: boolean | null }> = [];

  // Allow attributes outside category defs as long as they belong to the company
  // (gives sellers flexibility). They just won't be highlighted as required.
  const knownIds = new Set(defs.map((d) => d.attribute.id));
  const extraIds = inputs.map((i) => i.attributeId).filter((id) => !knownIds.has(id));
  let extraAttrs: { id: string; type: AttributeType; key: string; options: string[] }[] = [];
  if (extraIds.length) {
    extraAttrs = await prisma.attribute.findMany({
      where: { id: { in: extraIds }, companyId },
      select: { id: true, type: true, key: true, options: true },
    });
    if (extraAttrs.length !== extraIds.length) {
      throw new DomainError('bad_attribute', 'unknown attribute id for this company', 400);
    }
  }
  const extraByAttrId = new Map(extraAttrs.map((a) => [a.id, a]));

  for (const input of inputs) {
    const def = defByAttrId.get(input.attributeId);
    const meta = def
      ? { type: def.attribute.type, key: def.attribute.key, options: def.attribute.options }
      : extraByAttrId.get(input.attributeId);
    if (!meta) {
      throw new DomainError('bad_attribute', `unknown attribute ${input.attributeId}`, 400);
    }
    const row = { attributeId: input.attributeId, valueString: null as string | null, valueNumber: null as number | null, valueBool: null as boolean | null };
    if (input.value === null || input.value === undefined) {
      out.push(row);
      continue;
    }
    switch (meta.type) {
      case AttributeType.string:
        if (typeof input.value !== 'string') {
          throw new DomainError('bad_value', `attribute "${meta.key}" expects string`, 400);
        }
        row.valueString = input.value;
        break;
      case AttributeType.number:
        if (typeof input.value !== 'number') {
          throw new DomainError('bad_value', `attribute "${meta.key}" expects number`, 400);
        }
        row.valueNumber = input.value;
        break;
      case AttributeType.boolean:
        if (typeof input.value !== 'boolean') {
          throw new DomainError('bad_value', `attribute "${meta.key}" expects boolean`, 400);
        }
        row.valueBool = input.value;
        break;
      case AttributeType.enum:
        if (typeof input.value !== 'string' || !meta.options.includes(input.value)) {
          throw new DomainError(
            'bad_value',
            `attribute "${meta.key}" expects one of: ${meta.options.join(', ')}`,
            400,
          );
        }
        row.valueString = input.value;
        break;
    }
    out.push(row);
  }
  return out;
}

async function validateVariationAxes(
  categoryIds: string[],
  axes: string[],
  companyId: string,
): Promise<void> {
  if (axes.length === 0) return;
  // Axes must be attribute keys belonging to this company.
  const attrs = await prisma.attribute.findMany({
    where: { companyId, key: { in: axes } },
    select: { key: true },
  });
  const knownKeys = new Set(attrs.map((a) => a.key));
  for (const axis of axes) {
    if (!knownKeys.has(axis)) {
      throw new DomainError('bad_axis', `variation axis "${axis}" is not a known attribute`, 400);
    }
  }
}

export const productsRouter = Router();

productsRouter.use(requireCompany());

productsRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const { q, categoryId, brand, isActive, limit, offset } = listQuerySchema.parse(req.query);
    const where: Prisma.ProductWhereInput = {
      companyId: req.user!.companyId!,
      ...(isActive !== undefined ? { isActive } : {}),
      ...(brand ? { brand } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(categoryId ? { categories: { some: { categoryId } } } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          categories: { include: { category: true } },
          variants: { orderBy: { position: 'asc' } },
          images: { orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }] },
          productAttributes: { include: { attribute: true } },
        },
        orderBy: { updatedAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.product.count({ where }),
    ]);
    res.json({ items, total, limit, offset });
  }),
);

productsRouter.post(
  '/',
  asyncRoute(async (req, res) => {
    const data = productCreateSchema.parse(req.body);
    const companyId = req.user!.companyId!;

    if (data.categoryIds.length) {
      const owned = await prisma.category.count({
        where: { id: { in: data.categoryIds }, companyId },
      });
      if (owned !== data.categoryIds.length) {
        throw new DomainError('bad_categories', 'category not found for this company', 400);
      }
    }

    await validateVariationAxes(data.categoryIds, data.variationAxes, companyId);
    const attrRows = await validateProductAttributes(data.categoryIds, data.productAttributes, companyId);

    const slug = data.slug ?? slugify(data.name);
    if (!slug) throw new DomainError('bad_slug', 'cannot derive slug from name', 400);

    const created = await prisma.product.create({
      data: {
        companyId,
        sku: data.sku,
        slug,
        name: data.name,
        description: data.description,
        brand: data.brand ?? null,
        priceAmount: data.priceAmount,
        priceCurrency: data.priceCurrency,
        stock: data.stock,
        hasVariants: data.hasVariants,
        variationAxes: data.variationAxes,
        isActive: data.isActive,
        categories: data.categoryIds.length
          ? { create: data.categoryIds.map((categoryId) => ({ categoryId })) }
          : undefined,
        productAttributes: attrRows.length ? { create: attrRows } : undefined,
      },
      include: {
        categories: { include: { category: true } },
        variants: true,
        images: true,
        productAttributes: { include: { attribute: true } },
      },
    });
    await indexProduct(created.id);
    res.status(201).json(created);
  }),
);

productsRouter.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const product = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        categories: { include: { category: true } },
        variants: { include: { images: true }, orderBy: { position: 'asc' } },
        images: { orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }] },
        productAttributes: { include: { attribute: true } },
      },
    });
    if (!product || product.companyId !== req.user!.companyId) {
      throw new NotFoundError('product');
    }
    res.json(product);
  }),
);

productsRouter.patch(
  '/:id',
  asyncRoute(async (req, res) => {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.companyId !== req.user!.companyId) {
      throw new NotFoundError('product');
    }
    const data = productUpdateSchema.parse(req.body);
    const companyId = req.user!.companyId!;

    if (data.categoryIds) {
      const owned = await prisma.category.count({
        where: { id: { in: data.categoryIds }, companyId },
      });
      if (owned !== data.categoryIds.length) {
        throw new DomainError('bad_categories', 'category not found for this company', 400);
      }
    }
    if (data.variationAxes) {
      await validateVariationAxes(data.categoryIds ?? [], data.variationAxes, companyId);
    }
    let attrRows: Awaited<ReturnType<typeof validateProductAttributes>> | null = null;
    if (data.productAttributes) {
      // For attribute validation we need to know which categories the product is in
      const catIds: string[] =
        data.categoryIds ??
        (await prisma.productCategory
          .findMany({ where: { productId: existing.id }, select: { categoryId: true } })
          .then((rows) => rows.map((r) => r.categoryId)));
      attrRows = await validateProductAttributes(catIds, data.productAttributes, companyId);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (data.categoryIds) {
        await tx.productCategory.deleteMany({ where: { productId: req.params.id } });
        if (data.categoryIds.length) {
          await tx.productCategory.createMany({
            data: data.categoryIds.map((categoryId) => ({
              productId: req.params.id,
              categoryId,
            })),
          });
        }
      }
      if (attrRows) {
        await tx.productAttribute.deleteMany({ where: { productId: req.params.id } });
        if (attrRows.length) {
          await tx.productAttribute.createMany({
            data: attrRows.map((r) => ({ productId: req.params.id, ...r })),
          });
        }
      }
      return tx.product.update({
        where: { id: req.params.id },
        data: {
          ...(data.sku !== undefined ? { sku: data.sku } : {}),
          ...(data.slug !== undefined ? { slug: data.slug } : {}),
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.brand !== undefined ? { brand: data.brand ?? null } : {}),
          ...(data.priceAmount !== undefined ? { priceAmount: data.priceAmount } : {}),
          ...(data.priceCurrency !== undefined ? { priceCurrency: data.priceCurrency } : {}),
          ...(data.stock !== undefined ? { stock: data.stock } : {}),
          ...(data.hasVariants !== undefined ? { hasVariants: data.hasVariants } : {}),
          ...(data.variationAxes !== undefined ? { variationAxes: data.variationAxes } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
        include: {
          categories: { include: { category: true } },
          variants: { include: { images: true } },
          images: true,
          productAttributes: { include: { attribute: true } },
        },
      });
    });

    await recomputeRepresentativePrice(updated.id);
    await indexProduct(updated.id);
    res.json(updated);
  }),
);

productsRouter.delete(
  '/:id',
  asyncRoute(async (req, res) => {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.companyId !== req.user!.companyId) {
      throw new NotFoundError('product');
    }
    await prisma.product.delete({ where: { id: req.params.id } });
    await removeProduct(req.params.id);
    res.status(204).end();
  }),
);

// ───────── Product images ─────────

productsRouter.post(
  '/:id/images',
  asyncRoute(async (req, res) => {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product || product.companyId !== req.user!.companyId) throw new NotFoundError('product');
    const data = imageAttachSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      if (data.isPrimary) {
        await tx.productImage.updateMany({
          where: { productId: product.id },
          data: { isPrimary: false },
        });
      }
      const count = await tx.productImage.count({ where: { productId: product.id } });
      return tx.productImage.create({
        data: {
          productId: product.id,
          url: data.url,
          key: data.key,
          altText: data.altText ?? null,
          isPrimary: data.isPrimary ?? count === 0,
          position: data.position ?? count,
          width: data.width ?? null,
          height: data.height ?? null,
        },
      });
    });
    await indexProduct(product.id);
    res.status(201).json(created);
  }),
);

productsRouter.patch(
  '/:id/images/:imageId',
  asyncRoute(async (req, res) => {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product || product.companyId !== req.user!.companyId) throw new NotFoundError('product');
    const img = await prisma.productImage.findUnique({ where: { id: req.params.imageId } });
    if (!img || img.productId !== product.id) throw new NotFoundError('image');
    const data = imageAttachSchema.partial().parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      if (data.isPrimary) {
        await tx.productImage.updateMany({
          where: { productId: product.id, NOT: { id: img.id } },
          data: { isPrimary: false },
        });
      }
      return tx.productImage.update({
        where: { id: img.id },
        data: {
          ...(data.url !== undefined ? { url: data.url } : {}),
          ...(data.key !== undefined ? { key: data.key } : {}),
          ...(data.altText !== undefined ? { altText: data.altText ?? null } : {}),
          ...(data.isPrimary !== undefined ? { isPrimary: data.isPrimary } : {}),
          ...(data.position !== undefined ? { position: data.position } : {}),
          ...(data.width !== undefined ? { width: data.width ?? null } : {}),
          ...(data.height !== undefined ? { height: data.height ?? null } : {}),
        },
      });
    });
    await indexProduct(product.id);
    res.json(updated);
  }),
);

productsRouter.delete(
  '/:id/images/:imageId',
  asyncRoute(async (req, res) => {
    const product = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!product || product.companyId !== req.user!.companyId) throw new NotFoundError('product');
    const img = await prisma.productImage.findUnique({ where: { id: req.params.imageId } });
    if (!img || img.productId !== product.id) throw new NotFoundError('image');
    await prisma.productImage.delete({ where: { id: img.id } });
    await indexProduct(product.id);
    res.status(204).end();
  }),
);
