import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '@shoptimal/db-postgres';
import { es, searchProducts, type SearchRequest } from '../lib/es.js';
import { collectDescendantIds } from '../lib/category-tree.js';

function asyncRoute<T extends (...args: any[]) => Promise<unknown>>(fn: T) {
  return (req: any, res: any, next: any) => {
    fn(req, res, next).catch(next);
  };
}

const stringOrArray = z.union([z.string(), z.array(z.string())]);
const numOrArray = z.union([z.number(), z.array(z.number())]);

const searchBody = z.object({
  companyId: z.string().uuid().optional(),
  companySlug: z.string().optional(),
  q: z.string().optional(),
  filters: z
    .object({
      categoryId: stringOrArray.optional(),
      categorySlug: z.string().optional(),
      brand: stringOrArray.optional(),
      priceMin: z.number().int().nonnegative().optional(),
      priceMax: z.number().int().nonnegative().optional(),
      attributes: z.record(z.string(), z.union([stringOrArray, numOrArray])).optional(),
      inStock: z.boolean().optional(),
      isActive: z.boolean().optional(),
      includeSubcategories: z.boolean().optional().default(true),
    })
    .optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'newest']).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});

export const searchRouter = Router();

/**
 * POST /search/products
 * Public endpoint — used by storefronts AND by external AI search service.
 * Either companyId or companySlug is required.
 */
searchRouter.post(
  '/products',
  asyncRoute(async (req, res) => {
    const body = searchBody.parse(req.body);

    if (!body.companyId && !body.companySlug) {
      return res.status(400).json({
        error: 'missing_company',
        message: 'companyId or companySlug is required',
      });
    }

    // Resolve companySlug → companyId when needed
    let companyId = body.companyId;
    if (!companyId && body.companySlug) {
      const c = await prisma.company.findUnique({ where: { slug: body.companySlug } });
      if (!c) return res.status(404).json({ error: 'not_found', message: 'company' });
      companyId = c.id;
    }

    // Expand categorySlug → id; expand categoryId tree to include descendants
    let categoryIds: string[] | undefined;
    const includeSubs = body.filters?.includeSubcategories !== false;
    if (body.filters?.categorySlug) {
      const cat = await prisma.category.findUnique({
        where: { companyId_slug: { companyId: companyId!, slug: body.filters.categorySlug } },
      });
      if (cat) {
        const descendants = includeSubs ? await collectDescendantIds(cat.id) : [];
        categoryIds = [cat.id, ...descendants];
      } else {
        categoryIds = ['__no_match__'];
      }
    } else if (body.filters?.categoryId) {
      const ids = Array.isArray(body.filters.categoryId)
        ? body.filters.categoryId
        : [body.filters.categoryId];
      if (includeSubs) {
        const expanded = new Set<string>(ids);
        for (const id of ids) {
          const d = await collectDescendantIds(id);
          d.forEach((x) => expanded.add(x));
        }
        categoryIds = [...expanded];
      } else {
        categoryIds = ids;
      }
    }

    const esReq: SearchRequest = {
      companyId,
      q: body.q,
      filters: {
        categoryId: categoryIds,
        brand: body.filters?.brand,
        priceMin: body.filters?.priceMin,
        priceMax: body.filters?.priceMax,
        attributes: body.filters?.attributes as any,
        inStock: body.filters?.inStock,
        isActive: body.filters?.isActive,
      },
      sort: body.sort,
      limit: body.limit,
      offset: body.offset,
    };

    try {
      const result = await searchProducts(esReq);
      res.json(result);
    } catch (err: any) {
      return res.status(503).json({
        error: 'search_unavailable',
        message: 'elasticsearch unavailable',
        detail: String(err?.message ?? err),
      });
    }
  }),
);

searchRouter.get('/ping', async (_req, res) => {
  try {
    const ok = await es().ping();
    res.json({ ok });
  } catch (err) {
    res.status(503).json({ ok: false, error: String(err) });
  }
});
