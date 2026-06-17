import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import type { Express } from 'express';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import { signToken } from '@shoptimal/shared-auth';
import type {
  OrderModel as OrderMongooseModel,
  OrderNumberCounterModel as OrderNumberCounterMongooseModel,
} from '../../src/models/order.model.js';

const TEST_JWT_SECRET = 'order-service-integration-secret';
const DEFAULT_TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/shoptimal_order_service_test';

export interface CatalogImageFixture {
  url: string;
  isPrimary?: boolean;
  position?: number;
  key?: string;
  altText?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface CatalogCategoryFixture {
  productId: string;
  categoryId: string;
  category: {
    id: string;
    companyId: string;
    slug: string;
    name: string;
    parentId?: string | null;
  };
}

export interface CatalogProductAttributeFixture {
  productId: string;
  attributeId: string;
  valueString?: string | null;
  valueNumber?: number | null;
  valueBool?: boolean | null;
  attribute: {
    id: string;
    companyId: string;
    key: string;
    label: string;
    type: 'string' | 'number' | 'boolean' | 'enum';
    unit?: string | null;
    options: string[];
  };
}

export interface CatalogVariantFixture {
  id: string;
  sku: string;
  priceAmount: number;
  priceCurrency: string;
  stock?: number;
  options: Record<string, string | number | boolean>;
  isActive: boolean;
  images: CatalogImageFixture[];
  updatedAt?: string;
}

export interface CatalogProductFixture {
  id: string;
  companyId: string;
  sku: string;
  slug?: string;
  name: string;
  description: string;
  brand?: string | null;
  priceAmount: number;
  priceCurrency: string;
  stock?: number;
  hasVariants: boolean;
  variationAxes: string[];
  isActive: boolean;
  images: CatalogImageFixture[];
  variants: CatalogVariantFixture[];
  categories: CatalogCategoryFixture[];
  productAttributes: CatalogProductAttributeFixture[];
  updatedAt?: string;
}

export interface CatalogStub {
  url: string;
  clear: () => void;
  close: () => Promise<void>;
  registerFailure: (companySlug: string, productRef: string, status: number) => void;
  registerProduct: (companySlug: string, product: CatalogProductFixture) => void;
}

export interface CreateOrderBody {
  companySlug: string;
  companyId?: string;
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
  };
  items: Array<{
    productRef: string;
    variantId?: string;
    quantity: number;
  }>;
  source?: string;
  shippingAddress?: string;
}

export interface OrderResponse {
  orderId: string;
  orderNumber?: string;
  companyId: string;
  status: string;
  customer?: {
    name?: string;
    email?: string;
    normalizedEmail?: string;
  };
  items: Array<{
    productId: string;
    variantId?: string;
    sku: string;
    name: string;
    slug?: string;
    quantity: number;
    unitPrice: { amount: number; currency: string };
    lineTotal: { amount: number; currency: string };
    imageUrl?: string;
    variantOptions?: Record<string, string | number | boolean>;
    stockTrackingEnabled?: boolean;
    snapshotAt?: string;
    catalogUpdatedAt?: string;
  }>;
  total: { amount: number; currency: string };
  payment: { status: string };
  inventoryStatus: string;
  refundRequired: boolean;
  refundStatus: string;
  cancellationReason?: string;
  cancellationType?: string;
  timeline: Array<{ type: string; metadata?: Record<string, string | number | boolean | null> }>;
  statusHistory?: Array<{ from: string; to: string; reason?: string }>;
}

export interface ListOrdersResponse {
  items: OrderResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface ErrorResponse {
  error: string;
  message?: string;
  details?: unknown;
  requestId?: string;
}

export interface CreatedCheckout {
  order: OrderResponse;
  companyId: string;
  product: CatalogProductFixture;
}

export interface OrderServiceTestHarness {
  readonly app: Express;
  readonly catalogStub: CatalogStub;
  readonly OrderModel: OrderMongooseModel;
  readonly OrderNumberCounterModel: OrderNumberCounterMongooseModel;
  companyToken: (companyId: string) => string;
  createCheckout: () => Promise<CreatedCheckout>;
  createOrderBody: (companySlug: string, productRef: string, overrides?: Partial<CreateOrderBody>) => CreateOrderBody;
  expectOrderCount: (count: number) => Promise<void>;
  firstItem: <T>(items: readonly T[]) => T;
  persistedOrder: <T extends object = Record<string, unknown>>(orderId: string) => Promise<T>;
  productFixture: (companyId: string, overrides?: Partial<CatalogProductFixture>) => CatalogProductFixture;
  responseBody: <T>(response: { body: unknown }) => T;
  uniqueSlug: (prefix: string) => string;
}

export function setupOrderServiceTestHarness(): OrderServiceTestHarness {
  let app: Express | undefined;
  let catalogStub: CatalogStub | undefined;
  let OrderModel: OrderMongooseModel | undefined;
  let OrderNumberCounterModel: OrderNumberCounterMongooseModel | undefined;
  let disconnectMongo: (() => Promise<void>) | undefined;
  let allowDatabaseCleanup = false;

  beforeAll(async () => {
    const mongoUri = resolveTestMongoUri();
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'fatal';
    process.env.ORDER_PORT = '4003';
    process.env.MONGODB_URI = mongoUri;
    process.env.JWT_SECRET = TEST_JWT_SECRET;

    catalogStub = await startCatalogStub();
    process.env.CATALOG_URL = catalogStub.url;

    const [{ createApp }, mongoModule, modelModule] = await Promise.all([
      import('../../src/app.js'),
      import('../../src/db/mongo.js'),
      import('../../src/models/order.model.js'),
    ]);

    app = createApp();
    disconnectMongo = mongoModule.disconnectMongo;
    OrderModel = modelModule.OrderModel;
    OrderNumberCounterModel = modelModule.OrderNumberCounterModel;

    try {
      await mongoModule.connectMongo();
    } catch (err) {
      throw new Error(
        `order-service tests require a reachable, authenticated MongoDB test database; set ORDER_SERVICE_TEST_MONGODB_URI to a database name containing "test". ${errorMessage(err)}`,
      );
    }
    assertConnectedToTestDatabase();
    allowDatabaseCleanup = true;
    await dropTestDatabase();
    await Promise.all([OrderModel.syncIndexes(), OrderNumberCounterModel.syncIndexes()]);
  });

  beforeEach(async () => {
    getCatalogStub(catalogStub).clear();
    await Promise.all([
      getOrderModel(OrderModel).deleteMany({}).exec(),
      getOrderNumberCounterModel(OrderNumberCounterModel).deleteMany({}).exec(),
    ]);
  });

  afterAll(async () => {
    if (allowDatabaseCleanup && mongoose.connection.readyState === 1) {
      assertConnectedToTestDatabase();
      await dropTestDatabase();
    }
    await disconnectMongo?.();
    await catalogStub?.close();
  });

  return {
    get app() {
      return getApp(app);
    },
    get catalogStub() {
      return getCatalogStub(catalogStub);
    },
    get OrderModel() {
      return getOrderModel(OrderModel);
    },
    get OrderNumberCounterModel() {
      return getOrderNumberCounterModel(OrderNumberCounterModel);
    },
    companyToken,
    createCheckout: () => createCheckout(getApp(app), getCatalogStub(catalogStub)),
    createOrderBody,
    expectOrderCount: (count) => expectOrderCount(getOrderModel(OrderModel), count),
    firstItem,
    persistedOrder: (orderId) => persistedOrder(getOrderModel(OrderModel), orderId),
    productFixture,
    responseBody,
    uniqueSlug,
  };
}

export function createOrderBody(
  companySlug: string,
  productRef: string,
  overrides: Partial<CreateOrderBody> = {},
): CreateOrderBody {
  return {
    companySlug,
    customer: { name: 'Integration Buyer', email: 'Buyer@Example.COM' },
    items: [{ productRef, quantity: 2 }],
    source: 'integration-test',
    shippingAddress: 'Baku, Azerbaijan',
    ...overrides,
  };
}

export function productFixture(
  companyId: string,
  overrides: Partial<CatalogProductFixture> = {},
): CatalogProductFixture {
  const id = overrides.id ?? randomUUID();
  const resolvedCompanyId = overrides.companyId ?? companyId;
  const slug = overrides.slug ?? uniqueSlug('product');
  const sku = overrides.sku ?? `SKU-${id.slice(0, 8).toUpperCase()}`;
  const categoryId = randomUUID();
  const attributeId = randomUUID();
  return {
    id,
    companyId: resolvedCompanyId,
    sku,
    slug,
    name: overrides.name ?? `Product ${id.slice(0, 8)}`,
    description: overrides.description ?? 'Catalog marketing description that order-service must not snapshot.',
    brand: overrides.brand ?? 'Catalog Brand',
    priceAmount: overrides.priceAmount ?? 1500,
    priceCurrency: overrides.priceCurrency ?? 'USD',
    stock: overrides.stock ?? 10,
    hasVariants: overrides.hasVariants ?? false,
    variationAxes: overrides.variationAxes ?? [],
    isActive: overrides.isActive ?? true,
    images: overrides.images ?? [
      {
        url: 'https://example.com/product.jpg',
        key: `products/${id}.jpg`,
        altText: 'Product image',
        isPrimary: true,
        position: 0,
        width: 1200,
        height: 900,
      },
    ],
    variants: overrides.variants ?? [],
    categories: overrides.categories ?? [
      {
        productId: id,
        categoryId,
        category: {
          id: categoryId,
          companyId: resolvedCompanyId,
          slug: 'catalog-category',
          name: 'Catalog Category',
          parentId: null,
        },
      },
    ],
    productAttributes: overrides.productAttributes ?? [
      {
        productId: id,
        attributeId,
        valueString: 'cotton',
        valueNumber: null,
        valueBool: null,
        attribute: {
          id: attributeId,
          companyId: resolvedCompanyId,
          key: 'material',
          label: 'Material',
          type: 'string',
          unit: null,
          options: [],
        },
      },
    ],
    updatedAt: overrides.updatedAt ?? '2026-01-01T00:00:00.000Z',
  };
}

export function companyToken(companyId: string): string {
  return signToken(
    {
      sub: randomUUID(),
      email: 'seller@example.com',
      userType: 'company',
      companyId,
    },
    TEST_JWT_SECRET,
    '1h',
  );
}

export function firstItem<T>(items: readonly T[]): T {
  const item = items[0];
  if (!item) {
    throw new Error('expected at least one order item');
  }
  return item;
}

export function responseBody<T>(response: { body: unknown }): T {
  return response.body as T;
}

export function uniqueSlug(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

async function createCheckout(app: Express, catalogStub: CatalogStub): Promise<CreatedCheckout> {
  const companyId = randomUUID();
  const companySlug = uniqueSlug('protected');
  const product = productFixture(companyId);
  catalogStub.registerProduct(companySlug, product);

  const response = await request(app)
    .post('/')
    .send(createOrderBody(companySlug, product.slug ?? product.id));

  expect(response.status).toBe(201);
  return { order: responseBody<OrderResponse>(response), companyId, product };
}

async function persistedOrder<T extends object>(
  OrderModel: OrderMongooseModel,
  orderId: string,
): Promise<T> {
  const document = await OrderModel.findOne({ orderId }).lean().exec();
  if (!document) {
    throw new Error(`expected persisted order ${orderId}`);
  }
  return document as T;
}

async function expectOrderCount(OrderModel: OrderMongooseModel, count: number): Promise<void> {
  expect(await OrderModel.countDocuments({}).exec()).toBe(count);
}

async function startCatalogStub(): Promise<CatalogStub> {
  const stubApp = express();
  const products = new Map<string, CatalogProductFixture>();
  const failures = new Map<string, number>();

  stubApp.get('/companies/:companySlug/products/:productRef', (req, res) => {
    const companySlug = req.params.companySlug;
    const productRef = req.params.productRef;
    const key = catalogKey(companySlug, productRef);
    const failureStatus = failures.get(key);

    if (failureStatus !== undefined) {
      res.status(failureStatus).json({ error: 'catalog_stub_failure' });
      return;
    }

    const product = products.get(key);
    if (!product) {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    res.json(product);
  });

  const server = await listenOnRandomPort(stubApp);
  const address = server.address();
  if (!isAddressInfo(address)) {
    throw new Error('catalog stub did not start on a TCP port');
  }

  return {
    url: `http://127.0.0.1:${address.port}`,
    clear: () => {
      products.clear();
      failures.clear();
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
    registerFailure: (companySlug, productRef, status) => {
      failures.set(catalogKey(companySlug, productRef), status);
    },
    registerProduct: (companySlug, product) => {
      for (const ref of productRefs(product)) {
        products.set(catalogKey(companySlug, ref), product);
      }
    },
  };
}

function listenOnRandomPort(appToListen: Express): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = appToListen.listen(0, '127.0.0.1');
    server.once('listening', () => resolve(server));
    server.once('error', reject);
  });
}

function productRefs(product: CatalogProductFixture): string[] {
  return [product.id, product.sku, ...(product.slug ? [product.slug] : [])];
}

function catalogKey(companySlug: string | undefined, productRef: string | undefined): string {
  return `${companySlug ?? ''}:${productRef ?? ''}`;
}

function isAddressInfo(value: unknown): value is AddressInfo {
  return typeof value === 'object' && value !== null && 'port' in value && typeof value.port === 'number';
}

function resolveTestMongoUri(): string {
  const uri = process.env.ORDER_SERVICE_TEST_MONGODB_URI ?? DEFAULT_TEST_MONGO_URI;
  assertTestDatabaseName(databaseNameFromMongoUri(uri));
  return uri;
}

function databaseNameFromMongoUri(uri: string): string {
  const url = new URL(uri);
  const databaseName = decodeURIComponent(url.pathname.replace(/^\/+/, '').split('/')[0] ?? '');
  if (!databaseName) {
    throw new Error('ORDER_SERVICE_TEST_MONGODB_URI must include a database name containing "test"');
  }
  return databaseName;
}

function assertConnectedToTestDatabase(): void {
  assertTestDatabaseName(mongoose.connection.name);
}

function assertTestDatabaseName(databaseName: string): void {
  if (!databaseName.toLowerCase().includes('test')) {
    throw new Error(`refusing to run order-service tests against non-test Mongo database "${databaseName}"`);
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'MongoDB connection failed.';
}

async function dropTestDatabase(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB database handle is not available');
  }
  assertTestDatabaseName(db.databaseName);
  await db.dropDatabase();
}

function getApp(app: Express | undefined): Express {
  if (!app) {
    throw new Error('order-service test app has not been initialized');
  }
  return app;
}

function getCatalogStub(catalogStub: CatalogStub | undefined): CatalogStub {
  if (!catalogStub) {
    throw new Error('catalog stub has not been initialized');
  }
  return catalogStub;
}

function getOrderModel(OrderModel: OrderMongooseModel | undefined): OrderMongooseModel {
  if (!OrderModel) {
    throw new Error('OrderModel has not been initialized');
  }
  return OrderModel;
}

function getOrderNumberCounterModel(
  OrderNumberCounterModel: OrderNumberCounterMongooseModel | undefined,
): OrderNumberCounterMongooseModel {
  if (!OrderNumberCounterModel) {
    throw new Error('OrderNumberCounterModel has not been initialized');
  }
  return OrderNumberCounterModel;
}
