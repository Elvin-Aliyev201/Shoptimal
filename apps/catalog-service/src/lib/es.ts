import { Client, type estypes } from '@elastic/elasticsearch';
import { prisma, AttributeType } from '@shoptimal/db-postgres';
import { createLogger } from '@shoptimal/shared-logger';

const log = createLogger('catalog-service:es');

export const INDEX = 'shoptimal_products';

let client: Client | null = null;
export function es(): Client {
  if (!client) {
    client = new Client({
      node: process.env.ELASTICSEARCH_URL ?? 'http://shoptimal-elasticsearch:9200',
    });
  }
  return client;
}

/** Idempotent: creates index with our mapping if missing. */
export async function ensureIndex(): Promise<void> {
  const c = es();
  const exists = await c.indices.exists({ index: INDEX });
  if (exists) {
    log.info({ index: INDEX }, 'ES index already exists');
    return;
  }
  await c.indices.create({
    index: INDEX,
    settings: {
      analysis: {
        analyzer: {
          shoptimal_text: {
            type: 'standard',
            stopwords: '_none_',
          },
        },
      },
    },
    mappings: {
      properties: {
        id: { type: 'keyword' },
        companyId: { type: 'keyword' },
        companySlug: { type: 'keyword' },
        sku: { type: 'keyword' },
        slug: { type: 'keyword' },
        name: {
          type: 'text',
          analyzer: 'shoptimal_text',
          fields: { keyword: { type: 'keyword' } },
        },
        description: { type: 'text', analyzer: 'shoptimal_text' },
        brand: { type: 'keyword' },
        categoryIds: { type: 'keyword' },
        categoryPath: { type: 'keyword' },
        categoryNames: { type: 'text' },
        priceAmount: { type: 'integer' },
        priceCurrency: { type: 'keyword' },
        stock: { type: 'integer' },
        isActive: { type: 'boolean' },
        hasVariants: { type: 'boolean' },
        // flattened so any attribute key works: attributes.ram, attributes.color
        attributes: { type: 'flattened' },
        // variant.options flattened: variantOptions.color, variantOptions.size
        variantOptions: { type: 'flattened' },
        imageUrl: { type: 'keyword', index: false },
        createdAt: { type: 'date' },
        updatedAt: { type: 'date' },
      },
    },
  });
  log.info({ index: INDEX }, 'ES index created');
}

/** Build the ES document for one product. */
export async function buildProductDoc(productId: string) {
  const p = await prisma.product.findUnique({
    where: { id: productId },
    include: {
      company: { select: { id: true, slug: true } },
      categories: { include: { category: true } },
      variants: { where: { isActive: true } },
      images: { orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }], take: 1 },
      productAttributes: { include: { attribute: true } },
    },
  });
  if (!p) return null;

  const attributes: Record<string, string | number | boolean | (string | number)[]> = {};
  for (const pa of p.productAttributes) {
    const key = pa.attribute.key;
    let val: string | number | boolean | null = null;
    switch (pa.attribute.type) {
      case AttributeType.string:
      case AttributeType.enum:
        val = pa.valueString;
        break;
      case AttributeType.number:
        val = pa.valueNumber;
        break;
      case AttributeType.boolean:
        val = pa.valueBool;
        break;
    }
    if (val !== null && val !== undefined) attributes[key] = val;
  }

  // variantOptions: aggregate distinct values per axis for search facets.
  const variantOptions: Record<string, Set<string>> = {};
  for (const v of p.variants) {
    const opts = (v.options ?? {}) as Record<string, unknown>;
    for (const [k, val] of Object.entries(opts)) {
      if (val == null) continue;
      (variantOptions[k] ??= new Set()).add(String(val));
    }
  }
  const variantOptionsObj: Record<string, string[]> = {};
  for (const [k, set] of Object.entries(variantOptions)) variantOptionsObj[k] = [...set];

  return {
    id: p.id,
    companyId: p.companyId,
    companySlug: p.company.slug,
    sku: p.sku,
    slug: p.slug,
    name: p.name,
    description: p.description,
    brand: p.brand ?? null,
    categoryIds: p.categories.map((c) => c.categoryId),
    categoryPath: p.categories.map((c) => c.category.slug),
    categoryNames: p.categories.map((c) => c.category.name).join(' '),
    priceAmount: p.priceAmount,
    priceCurrency: p.priceCurrency,
    stock: p.hasVariants ? p.variants.reduce((s, v) => s + v.stock, 0) : p.stock,
    isActive: p.isActive,
    hasVariants: p.hasVariants,
    attributes,
    variantOptions: variantOptionsObj,
    imageUrl: p.images[0]?.url ?? null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export async function indexProduct(productId: string): Promise<void> {
  const doc = await buildProductDoc(productId);
  if (!doc) {
    await removeProduct(productId).catch(() => {});
    return;
  }
  try {
    await es().index({ index: INDEX, id: productId, document: doc, refresh: false });
  } catch (err) {
    log.warn({ err, productId }, 'ES index failed');
  }
}

export async function removeProduct(productId: string): Promise<void> {
  try {
    await es().delete({ index: INDEX, id: productId });
  } catch (err: any) {
    if (err?.meta?.statusCode !== 404) log.warn({ err, productId }, 'ES delete failed');
  }
}

export interface SearchRequest {
  companyId?: string;
  companySlug?: string;
  q?: string;
  filters?: {
    categoryId?: string | string[];
    brand?: string | string[];
    priceMin?: number;
    priceMax?: number;
    attributes?: Record<string, string | string[] | number | number[]>;
    inStock?: boolean;
    isActive?: boolean;
  };
  sort?: 'relevance' | 'price_asc' | 'price_desc' | 'newest';
  limit?: number;
  offset?: number;
}

export async function searchProducts(req: SearchRequest) {
  const limit = Math.min(Math.max(req.limit ?? 24, 1), 100);
  const offset = Math.max(req.offset ?? 0, 0);

  const must: estypes.QueryDslQueryContainer[] = [];
  const filter: estypes.QueryDslQueryContainer[] = [];

  if (req.companyId) filter.push({ term: { companyId: req.companyId } });
  if (req.companySlug) filter.push({ term: { companySlug: req.companySlug } });

  // Default to active-only unless explicitly false
  const isActive = req.filters?.isActive;
  if (isActive !== false) filter.push({ term: { isActive: true } });

  if (req.q && req.q.trim().length > 0) {
    must.push({
      multi_match: {
        query: req.q,
        type: 'best_fields',
        fields: ['name^4', 'name.keyword^6', 'brand^3', 'description', 'categoryNames^2', 'sku^2'],
        fuzziness: 'AUTO',
      },
    });
  }

  if (req.filters?.brand) {
    const brands = Array.isArray(req.filters.brand) ? req.filters.brand : [req.filters.brand];
    filter.push({ terms: { brand: brands } });
  }

  if (req.filters?.categoryId) {
    const ids = Array.isArray(req.filters.categoryId)
      ? req.filters.categoryId
      : [req.filters.categoryId];
    filter.push({ terms: { categoryIds: ids } });
  }

  if (req.filters?.priceMin !== undefined || req.filters?.priceMax !== undefined) {
    const range: Record<string, number> = {};
    if (req.filters?.priceMin !== undefined) range.gte = req.filters.priceMin;
    if (req.filters?.priceMax !== undefined) range.lte = req.filters.priceMax;
    filter.push({ range: { priceAmount: range } });
  }

  if (req.filters?.inStock) filter.push({ range: { stock: { gt: 0 } } });

  if (req.filters?.attributes) {
    for (const [k, raw] of Object.entries(req.filters.attributes)) {
      const values = Array.isArray(raw) ? raw : [raw];
      // flattened field uses dot notation
      filter.push({
        terms: { [`attributes.${k}`]: values.map(String) } as any,
      });
    }
  }

  let sort: estypes.SortCombinations[] = ['_score'];
  switch (req.sort) {
    case 'price_asc':
      sort = [{ priceAmount: 'asc' }];
      break;
    case 'price_desc':
      sort = [{ priceAmount: 'desc' }];
      break;
    case 'newest':
      sort = [{ createdAt: 'desc' }];
      break;
  }

  const body = await es().search({
    index: INDEX,
    from: offset,
    size: limit,
    sort,
    query: { bool: { must, filter } },
    aggs: {
      brands: { terms: { field: 'brand', size: 50, missing: '' } },
      categories: { terms: { field: 'categoryIds', size: 50 } },
      priceRange: { stats: { field: 'priceAmount' } },
      // Note: aggregating arbitrary flattened keys requires explicit per-key aggs.
      // For known attribute keys, the caller can request follow-up aggs. Here we
      // expose a few common ones via runtime fields would be heavy — return
      // attribute facets via a second pass in route handler if needed.
    },
  });

  const hits = body.hits.hits.map((h) => h._source as any);
  const total =
    typeof body.hits.total === 'number'
      ? body.hits.total
      : (body.hits.total?.value ?? hits.length);

  const aggs = body.aggregations as any;
  const brandBuckets = aggs?.brands?.buckets ?? [];
  const categoryBuckets = aggs?.categories?.buckets ?? [];
  const priceStats = aggs?.priceRange ?? {};

  return {
    items: hits,
    total,
    facets: {
      brands: brandBuckets
        .filter((b: any) => b.key)
        .map((b: any) => ({ value: b.key, count: b.doc_count })),
      categories: categoryBuckets.map((b: any) => ({ id: b.key, count: b.doc_count })),
      priceRange: {
        min: priceStats.min ?? null,
        max: priceStats.max ?? null,
      },
    },
  };
}
