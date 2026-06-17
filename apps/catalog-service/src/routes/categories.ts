import { Router } from 'express';
import { z } from 'zod';
import { prisma, type Category } from '@shoptimal/db-postgres';
import { requireCompany } from '@shoptimal/shared-auth';
import { DomainError, NotFoundError } from '@shoptimal/shared-errors';
import { slugify } from '../lib/slug.js';
import { collectInheritedAttributes } from '../lib/category-tree.js';

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

interface CategoryNode extends Category {
  children: CategoryNode[];
}

function buildTree(flat: Category[]): CategoryNode[] {
  const byId = new Map<string, CategoryNode>();
  for (const c of flat) byId.set(c.id, { ...c, children: [] });
  const roots: CategoryNode[] = [];
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRec = (nodes: CategoryNode[]) => {
    nodes.sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
    for (const n of nodes) sortRec(n.children);
  };
  sortRec(roots);
  return roots;
}

const createSchema = z.object({
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(48).optional(),
  parentId: z.string().uuid().nullable().optional(),
  position: z.number().int().min(0).max(9999).default(0),
});

const updateSchema = createSchema.partial();

const attachSchema = z.object({
  attributeId: z.string().uuid(),
  isRequired: z.boolean().default(false),
  isFilterable: z.boolean().default(true),
  isVariationAxis: z.boolean().default(false),
  displayOrder: z.number().int().min(0).max(9999).default(0),
});

export const categoriesRouter = Router();

categoriesRouter.use(requireCompany());

categoriesRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    const tree = req.query.tree === '1' || req.query.tree === 'true';
    const items = await prisma.category.findMany({
      where: { companyId: req.user!.companyId! },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
    if (tree) {
      res.json({ items: buildTree(items) });
    } else {
      res.json({ items });
    }
  }),
);

categoriesRouter.get(
  '/:id',
  asyncRoute(async (req, res) => {
    const cat = await prisma.category.findUnique({
      where: { id: req.params.id },
      include: { parent: true, children: true },
    });
    if (!cat || cat.companyId !== req.user!.companyId) throw new NotFoundError('category');
    res.json(cat);
  }),
);

categoriesRouter.post(
  '/',
  asyncRoute(async (req, res) => {
    const data = createSchema.parse(req.body);

    if (data.parentId) {
      const parent = await prisma.category.findUnique({ where: { id: data.parentId } });
      if (!parent || parent.companyId !== req.user!.companyId) {
        throw new DomainError('bad_parent', 'parent category not found', 400);
      }
    }

    const slug = data.slug ?? slugify(data.name);
    if (!slug) throw new DomainError('bad_slug', 'cannot derive slug from name', 400);

    const existing = await prisma.category.findUnique({
      where: { companyId_slug: { companyId: req.user!.companyId!, slug } },
    });
    if (existing) throw new DomainError('slug_taken', 'category slug already exists', 409);

    const created = await prisma.category.create({
      data: {
        companyId: req.user!.companyId!,
        name: data.name,
        slug,
        parentId: data.parentId ?? null,
        position: data.position ?? 0,
      },
    });
    res.status(201).json(created);
  }),
);

categoriesRouter.patch(
  '/:id',
  asyncRoute(async (req, res) => {
    const cat = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!cat || cat.companyId !== req.user!.companyId) throw new NotFoundError('category');
    const data = updateSchema.parse(req.body);

    if (data.parentId !== undefined && data.parentId !== null) {
      if (data.parentId === cat.id) throw new DomainError('self_parent', 'cannot parent to self', 400);
      const parent = await prisma.category.findUnique({ where: { id: data.parentId } });
      if (!parent || parent.companyId !== req.user!.companyId) {
        throw new DomainError('bad_parent', 'parent category not found', 400);
      }
    }

    const updated = await prisma.category.update({
      where: { id: req.params.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.slug !== undefined ? { slug: data.slug } : {}),
        ...(data.parentId !== undefined ? { parentId: data.parentId } : {}),
        ...(data.position !== undefined ? { position: data.position } : {}),
      },
    });
    res.json(updated);
  }),
);

categoriesRouter.delete(
  '/:id',
  asyncRoute(async (req, res) => {
    const cat = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!cat || cat.companyId !== req.user!.companyId) throw new NotFoundError('category');
    await prisma.category.delete({ where: { id: req.params.id } });
    res.status(204).end();
  }),
);

// ───────── Attribute attachments ─────────

categoriesRouter.get(
  '/:id/attributes',
  asyncRoute(async (req, res) => {
    const cat = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!cat || cat.companyId !== req.user!.companyId) throw new NotFoundError('category');
    const items = await collectInheritedAttributes(req.params.id);
    res.json({ items });
  }),
);

categoriesRouter.post(
  '/:id/attributes',
  asyncRoute(async (req, res) => {
    const cat = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!cat || cat.companyId !== req.user!.companyId) throw new NotFoundError('category');
    const data = attachSchema.parse(req.body);

    const attr = await prisma.attribute.findUnique({ where: { id: data.attributeId } });
    if (!attr || attr.companyId !== req.user!.companyId) throw new NotFoundError('attribute');

    const link = await prisma.categoryAttribute.upsert({
      where: {
        categoryId_attributeId: { categoryId: req.params.id, attributeId: data.attributeId },
      },
      create: {
        categoryId: req.params.id,
        attributeId: data.attributeId,
        isRequired: data.isRequired,
        isFilterable: data.isFilterable,
        isVariationAxis: data.isVariationAxis,
        displayOrder: data.displayOrder,
      },
      update: {
        isRequired: data.isRequired,
        isFilterable: data.isFilterable,
        isVariationAxis: data.isVariationAxis,
        displayOrder: data.displayOrder,
      },
      include: { attribute: true },
    });
    res.status(201).json(link);
  }),
);

categoriesRouter.delete(
  '/:id/attributes/:attributeId',
  asyncRoute(async (req, res) => {
    const cat = await prisma.category.findUnique({ where: { id: req.params.id } });
    if (!cat || cat.companyId !== req.user!.companyId) throw new NotFoundError('category');
    await prisma.categoryAttribute
      .delete({
        where: {
          categoryId_attributeId: {
            categoryId: req.params.id,
            attributeId: req.params.attributeId,
          },
        },
      })
      .catch(() => {
        throw new NotFoundError('category_attribute_link');
      });
    res.status(204).end();
  }),
);
