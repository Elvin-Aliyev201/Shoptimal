import { Router } from 'express';
import { z } from 'zod';
import { prisma, type Category } from '@shoptimal/db-postgres';
import { NotFoundError } from '@shoptimal/shared-errors';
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

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const companiesRouter = Router();

// Public storefront — get company
companiesRouter.get(
  '/:slug',
  asyncRoute(async (req, res) => {
    const company = await prisma.company.findUnique({
      where: { slug: req.params.slug },
      include: { addresses: true },
    });
    if (!company) throw new NotFoundError('company');
    res.json(company);
  }),
);

// Public storefront — category tree
companiesRouter.get(
  '/:slug/categories',
  asyncRoute(async (req, res) => {
    const company = await prisma.company.findUnique({ where: { slug: req.params.slug } });
    if (!company) throw new NotFoundError('company');
    const cats = await prisma.category.findMany({
      where: { companyId: company.id },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
    const tree = req.query.tree === '1' || req.query.tree === 'true';
    res.json({ items: tree ? buildTree(cats) : cats });
  }),
);

companiesRouter.get(
  '/:slug/categories/:catSlug',
  asyncRoute(async (req, res) => {
    const company = await prisma.company.findUnique({ where: { slug: req.params.slug } });
    if (!company) throw new NotFoundError('company');
    const cat = await prisma.category.findUnique({
      where: { companyId_slug: { companyId: company.id, slug: req.params.catSlug } },
    });
    if (!cat) throw new NotFoundError('category');
    const attributes = await collectInheritedAttributes(cat.id);
    res.json({ ...cat, attributes });
  }),
);

companiesRouter.get(
  '/:slug/products',
  asyncRoute(async (req, res) => {
    const { limit } = listQuery.parse(req.query);
    const company = await prisma.company.findUnique({ where: { slug: req.params.slug } });
    if (!company) throw new NotFoundError('company');
    const products = await prisma.product.findMany({
      where: { companyId: company.id, isActive: true },
      include: {
        variants: { where: { isActive: true } },
        categories: { include: { category: true } },
        images: { orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }] },
        productAttributes: { include: { attribute: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: limit,
    });
    res.json({
      company: { id: company.id, slug: company.slug, name: company.name },
      items: products,
    });
  }),
);

companiesRouter.get(
  '/:slug/products/:productSlug',
  asyncRoute(async (req, res) => {
    const company = await prisma.company.findUnique({ where: { slug: req.params.slug } });
    if (!company) throw new NotFoundError('company');

    // Allow lookup by either slug or id for backward-compat with old urls
    const product = await prisma.product.findFirst({
      where: {
        companyId: company.id,
        OR: [{ slug: req.params.productSlug }, { id: req.params.productSlug }],
      },
      include: {
        variants: {
          where: { isActive: true },
          include: { images: true },
          orderBy: { position: 'asc' },
        },
        categories: { include: { category: true } },
        images: { orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }] },
        productAttributes: { include: { attribute: true } },
      },
    });
    if (!product) throw new NotFoundError('product');
    res.json(product);
  }),
);
