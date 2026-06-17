import axios, { type AxiosError } from 'axios';
import { z } from 'zod';
import { DomainError, NotFoundError } from '@shoptimal/shared-errors';
import { createLogger } from '@shoptimal/shared-logger';
import { env } from '../env.js';
import type { Money, VariantOptions } from '../models/order.model.js';

const log = createLogger('order-service:catalog-client');

const catalogApi = axios.create({
  baseURL: env.CATALOG_URL,
  timeout: 5_000,
});

const uuidSchema = z.string().uuid();
const currencySchema = z
  .string({ required_error: 'priceCurrency is required', invalid_type_error: 'priceCurrency must be a string' })
  .regex(/^[A-Z]{3}$/, 'priceCurrency must be an uppercase 3-letter code');
const priceAmountSchema = z
  .number({ required_error: 'priceAmount is required', invalid_type_error: 'priceAmount must be a number' })
  .int('priceAmount must be an integer minor unit')
  .nonnegative('priceAmount must be nonnegative')
  .max(Number.MAX_SAFE_INTEGER, 'priceAmount exceeds safe integer range');
const stockSchema = z
  .number({ invalid_type_error: 'stock must be a number' })
  .int('stock must be an integer')
  .nonnegative('stock must be nonnegative')
  .max(Number.MAX_SAFE_INTEGER, 'stock exceeds safe integer range');
const variantOptionsSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({});

const catalogImageSchema = z
  .object({
    url: z.string().url(),
    isPrimary: z.boolean().optional(),
    position: z.number().int().optional(),
  })
  .passthrough();

const catalogVariantSchema = z
  .object({
    id: uuidSchema,
    sku: z.string().min(1),
    priceAmount: priceAmountSchema,
    priceCurrency: currencySchema,
    stock: stockSchema.optional(),
    options: variantOptionsSchema,
    isActive: z.boolean(),
    images: z.array(catalogImageSchema).default([]),
    updatedAt: z.coerce.date().optional(),
  })
  .passthrough();

const catalogProductSchema = z
  .object({
    id: uuidSchema,
    companyId: uuidSchema,
    sku: z.string().min(1),
    slug: z.string().min(1).optional(),
    name: z.string().min(1),
    priceAmount: priceAmountSchema,
    priceCurrency: currencySchema,
    stock: stockSchema.optional(),
    hasVariants: z.boolean(),
    isActive: z.boolean(),
    images: z.array(catalogImageSchema).default([]),
    variants: z.array(catalogVariantSchema).default([]),
    updatedAt: z.coerce.date().optional(),
  })
  .passthrough();

type CatalogProduct = z.infer<typeof catalogProductSchema>;
type CatalogVariant = z.infer<typeof catalogVariantSchema>;
type CatalogImage = z.infer<typeof catalogImageSchema>;

export interface GetProductForOrderInput {
  companySlug: string;
  productRef: string;
  variantId?: string;
  requestId?: string;
}

export interface CatalogProductSnapshot {
  companyId: string;
  productId: string;
  variantId?: string;
  sku: string;
  name: string;
  slug?: string;
  unitPrice: Money;
  imageUrl?: string;
  variantOptions?: VariantOptions;
  stock?: number;
  catalogUpdatedAt?: Date;
}

export async function getProductForOrder(input: GetProductForOrderInput): Promise<CatalogProductSnapshot> {
  try {
    const response = await catalogApi.get<unknown>(
      `/companies/${encodeURIComponent(input.companySlug)}/products/${encodeURIComponent(input.productRef)}`,
    );
    const product = parseCatalogProduct(response.data, input.requestId);
    return normalizeProductSnapshot(product, input.variantId);
  } catch (err) {
    throw toCatalogDomainError(err, input.requestId);
  }
}

function parseCatalogProduct(data: unknown, requestId: string | undefined): CatalogProduct {
  const result = catalogProductSchema.safeParse(data);
  if (!result.success) {
    log.warn(
      { requestId, issues: result.error.issues.map((issue) => ({ code: issue.code, path: issue.path, message: issue.message })) },
      'catalog product response failed validation',
    );
    throw new DomainError(
      'bad_catalog_response',
      'catalog-service returned invalid product data',
      502,
      result.error.flatten(),
    );
  }
  return result.data;
}

function normalizeProductSnapshot(product: CatalogProduct, variantId?: string): CatalogProductSnapshot {
  if (!product.isActive) {
    throw new DomainError('inactive_product', 'product is inactive', 400);
  }

  const variant = selectVariant(product, variantId);
  const priceSource = variant ?? product;
  const stock = variant ? variant.stock : product.stock;
  const imageUrl = pickImageUrl(variant?.images ?? []) ?? pickImageUrl(product.images);
  const variantOptions = variant ? nonEmptyVariantOptions(variant.options) : undefined;
  const catalogUpdatedAt = latestDate(product.updatedAt, variant?.updatedAt);

  return {
    companyId: product.companyId,
    productId: product.id,
    ...(variant ? { variantId: variant.id } : {}),
    sku: variant?.sku ?? product.sku,
    name: product.name,
    ...(product.slug ? { slug: product.slug } : {}),
    unitPrice: {
      amount: priceSource.priceAmount,
      currency: priceSource.priceCurrency,
    },
    ...(imageUrl ? { imageUrl } : {}),
    ...(variantOptions ? { variantOptions } : {}),
    ...(stock !== undefined ? { stock } : {}),
    ...(catalogUpdatedAt ? { catalogUpdatedAt } : {}),
  };
}

function selectVariant(product: CatalogProduct, variantId?: string): CatalogVariant | undefined {
  if (!product.hasVariants) {
    if (variantId) throw new NotFoundError('variant');
    return undefined;
  }

  if (!variantId) {
    throw new DomainError('variant_required', 'variantId is required for products with variants', 400);
  }

  const variant = product.variants.find((candidate) => candidate.id === variantId);
  if (!variant || !variant.isActive) {
    throw new NotFoundError('variant');
  }
  return variant;
}

function pickImageUrl(images: readonly CatalogImage[]): string | undefined {
  const primary = images.find((image) => image.isPrimary);
  return primary?.url ?? images[0]?.url;
}

function nonEmptyVariantOptions(options: VariantOptions): VariantOptions | undefined {
  if (Object.keys(options).length === 0) {
    return undefined;
  }
  return { ...options };
}

function latestDate(...dates: Array<Date | undefined>): Date | undefined {
  let latest: Date | undefined;
  for (const date of dates) {
    if (!date) {
      continue;
    }
    if (!latest || date.getTime() > latest.getTime()) {
      latest = date;
    }
  }
  return latest;
}

function toCatalogDomainError(err: unknown, requestId: string | undefined): DomainError {
  if (err instanceof DomainError) {
    return err;
  }

  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const details = axiosErrorDetails(err);
    const logContext = { requestId, ...details };
    if (status === 404) {
      return new NotFoundError('product');
    }

    if (isUnavailableCatalogStatus(status)) {
      log.warn(logContext, 'catalog product lookup unavailable');
      return new DomainError(
        'catalog_unavailable',
        'catalog-service is unavailable',
        503,
        status ? { status } : undefined,
      );
    }

    if (isUnexpectedCatalogClientStatus(status)) {
      log.warn(logContext, 'catalog product lookup returned unexpected client error');
      return new DomainError(
        'bad_catalog_response',
        'catalog-service returned invalid product data',
        502,
        { status },
      );
    }

    log.warn(logContext, 'catalog product lookup failed');
    return new DomainError('catalog_unavailable', 'catalog-service is unavailable', 503, { status });
  }

  log.warn({ requestId, err }, 'catalog product lookup failed');
  return new DomainError('catalog_unavailable', 'catalog-service is unavailable', 503);
}

function isUnavailableCatalogStatus(status: number | undefined): boolean {
  return status === undefined || status === 429 || status >= 500;
}

function isUnexpectedCatalogClientStatus(status: number | undefined): status is number {
  return status !== undefined && status >= 400 && status < 500;
}

function axiosErrorDetails(err: AxiosError<unknown>): { status?: number; code?: string; message: string } {
  const details: { status?: number; code?: string; message: string } = {
    message: err.message,
  };
  const status = err.response?.status;
  if (typeof status === 'number') {
    details.status = status;
  }
  if (err.code) {
    details.code = err.code;
  }
  return details;
}
