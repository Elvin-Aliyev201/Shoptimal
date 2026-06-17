import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  type ErrorResponse,
  type ListOrdersResponse,
  type OrderResponse,
  setupOrderServiceTestHarness,
} from '../support/order-service-test-harness.js';

interface HealthResponse {
  ok: boolean;
  service: string;
  status: 'alive';
}

interface ReadyResponse {
  ok: boolean;
  service: string;
  status: 'ready' | 'not_ready';
  checks: {
    mongo: 'ok' | 'failed';
    config: 'ok';
  };
  requestId?: string;
}

type JsonRecord = Record<string, unknown>;

const harness = setupOrderServiceTestHarness();

describe('order-service API contracts', () => {
  it('GET /health returns the liveness contract with request id echo', async () => {
    const requestId = 'contract-health-id';
    const response = await request(harness.app).get('/health').set('X-Request-Id', requestId);

    expect(response.status).toBe(200);
    assertJsonResponse(response);
    expect(response.headers['x-request-id']).toBe(requestId);
    expect(Object.keys(response.body).sort()).toEqual(['ok', 'service', 'status']);
    expect(harness.responseBody<HealthResponse>(response)).toEqual({
      ok: true,
      service: 'order-service',
      status: 'alive',
    });
  });

  it('GET /ready returns the readiness contract while Mongo is connected', async () => {
    const response = await request(harness.app).get('/ready');

    expect(response.status).toBe(200);
    assertJsonResponse(response);
    assertResponseRequestIdHeader(response);
    expect(Object.keys(response.body).sort()).toEqual(['checks', 'ok', 'service', 'status']);
    expect(harness.responseBody<ReadyResponse>(response)).toMatchObject({
      ok: true,
      service: 'order-service',
      status: 'ready',
      checks: { mongo: 'ok', config: 'ok' },
    });
  });

  it('GET /ready returns not-ready while Mongo is disconnected', async () => {
    const mongoModule = await import('../../src/db/mongo.js');
    await mongoModule.disconnectMongo();

    try {
      const response = await request(harness.app).get('/ready').set('X-Request-Id', 'contract-ready-not-ready');

      expect(response.status).toBe(503);
      assertJsonResponse(response);
      expect(response.headers['x-request-id']).toBe('contract-ready-not-ready');
      expect(Object.keys(response.body).sort()).toEqual(['checks', 'ok', 'requestId', 'service', 'status']);
      expect(harness.responseBody<ReadyResponse>(response)).toEqual({
        ok: false,
        service: 'order-service',
        status: 'not_ready',
        checks: { mongo: 'failed', config: 'ok' },
        requestId: 'contract-ready-not-ready',
      });
    } finally {
      await mongoModule.connectMongo();
    }
  });

  it('POST / returns the public checkout order contract', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('contract-create');
    const product = harness.productFixture(companyId);
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .set('Idempotency-Key', 'contract-create-order')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id));

    expect(response.status).toBe(201);
    assertJsonResponse(response);
    assertResponseRequestIdHeader(response);
    const order = harness.responseBody<OrderResponse>(response);
    assertOrderContract(order);
    expect(order.companyId).toBe(companyId);
    expect(order.status).toBe('pending');
    expect(order.payment.status).toBe('unpaid');
    expect(order.items).toHaveLength(1);
    expect(order.timeline.map((event) => event.type)).toEqual(['order_created', 'inventory_status_changed']);
  });

  it('GET / returns the protected list contract', async () => {
    const { companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .get('/?limit=50&offset=0')
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`);

    expect(response.status).toBe(200);
    assertJsonResponse(response);
    assertResponseRequestIdHeader(response);
    expect(Object.keys(response.body).sort()).toEqual(['items', 'limit', 'offset', 'total']);
    const list = harness.responseBody<ListOrdersResponse>(response);
    expect(list.limit).toBe(50);
    expect(list.offset).toBe(0);
    expect(list.total).toBe(1);
    expect(list.items).toHaveLength(1);
    assertOrderContract(list.items[0]);
  });

  it('GET /:id returns the protected detail contract', async () => {
    const { order, companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .get(`/${order.orderId}`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`);

    expect(response.status).toBe(200);
    assertJsonResponse(response);
    assertResponseRequestIdHeader(response);
    const detail = harness.responseBody<OrderResponse>(response);
    assertOrderContract(detail);
    expect(detail.orderId).toBe(order.orderId);
  });

  it('GET /:id rejects invalid order ids', async () => {
    const response = await request(harness.app)
      .get('/not-a-valid-order-id')
      .set('Authorization', `Bearer ${harness.companyToken(randomUUID())}`);

    expect(response.status).toBe(400);
    assertJsonResponse(response);
    assertErrorContract(response, 'validation_error', true);
  });

  it('GET /:id returns not_found for an unknown order id', async () => {
    const response = await request(harness.app)
      .get(`/${randomUUID()}`)
      .set('Authorization', `Bearer ${harness.companyToken(randomUUID())}`);

    expect(response.status).toBe(404);
    assertJsonResponse(response);
    assertErrorContract(response, 'not_found', true);
  });

  it('PATCH /:id/status returns the status update contract', async () => {
    const { order, companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`)
      .send({ status: 'confirmed', reason: 'contract accepted' });

    expect(response.status).toBe(200);
    assertJsonResponse(response);
    assertResponseRequestIdHeader(response);
    const updated = harness.responseBody<OrderResponse>(response);
    assertOrderContract(updated);
    expect(updated.status).toBe('confirmed');
    expect(updated.statusHistory).toEqual([
      expect.objectContaining({ from: 'pending', to: 'confirmed', reason: 'contract accepted' }),
    ]);
    expect(updated.timeline.map((event) => event.type)).toContain('status_changed');
  });

  it('PATCH /:id/status rejects invalid order ids', async () => {
    const response = await request(harness.app)
      .patch('/not-a-valid-order-id/status')
      .set('Authorization', `Bearer ${harness.companyToken(randomUUID())}`)
      .send({ status: 'confirmed' });

    expect(response.status).toBe(400);
    assertJsonResponse(response);
    assertErrorContract(response, 'validation_error', true);
  });

  it('PATCH /:id/status rejects invalid status enum values', async () => {
    const { order, companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`)
      .send({ status: 'processing' });

    expect(response.status).toBe(400);
    assertJsonResponse(response);
    assertErrorContract(response, 'validation_error', true);
  });

  it('PATCH /:id/status rejects invalid request bodies', async () => {
    const { order, companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`)
      .send({ reason: 'missing required status' });

    expect(response.status).toBe(400);
    assertJsonResponse(response);
    assertErrorContract(response, 'validation_error', true);
  });

  it('PATCH /:id/status rejects unknown request fields', async () => {
    const { order, companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`)
      .send({ status: 'confirmed', unexpected: true });

    expect(response.status).toBe(400);
    assertJsonResponse(response);
    assertErrorContract(response, 'validation_error', true);
  });

  it('PATCH /:id/status returns not_found for an unknown order id', async () => {
    const response = await request(harness.app)
      .patch(`/${randomUUID()}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(randomUUID())}`)
      .send({ status: 'confirmed' });

    expect(response.status).toBe(404);
    assertJsonResponse(response);
    assertErrorContract(response, 'not_found', true);
  });

  it('validation errors return the safe error contract with requestId', async () => {
    const response = await request(harness.app)
      .post('/')
      .set('X-Request-Id', 'contract-validation-error')
      .send({ companySlug: harness.uniqueSlug('bad-request'), customer: { email: 'buyer@example.com' }, items: [] });

    expect(response.status).toBe(400);
    assertJsonResponse(response);
    assertErrorContract(response, 'validation_error', true);
    expect(harness.responseBody<ErrorResponse>(response).message).toBe('invalid request');
    expect(harness.responseBody<ErrorResponse>(response).details).toBeDefined();
  });

  it('protected endpoints return the missing auth contract', async () => {
    const response = await request(harness.app).get('/');

    expect(response.status).toBe(401);
    assertJsonResponse(response);
    assertResponseRequestIdHeader(response);
    const body = harness.responseBody<ErrorResponse>(response);
    expect(body).toMatchObject({ error: 'unauthorized', message: 'missing bearer token' });
  });

  it('cross-company detail lookup returns a safe not_found contract', async () => {
    const { order } = await harness.createCheckout();

    const response = await request(harness.app)
      .get(`/${order.orderId}`)
      .set('Authorization', `Bearer ${harness.companyToken(randomUUID())}`);

    expect(response.status).toBe(404);
    assertJsonResponse(response);
    assertErrorContract(response, 'not_found', true);
  });

  it('invalid transitions return the business error contract', async () => {
    const { order, companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`)
      .send({ status: 'delivered' });

    expect(response.status).toBe(400);
    assertJsonResponse(response);
    assertErrorContract(response, 'invalid_status_transition', true);
    expect(harness.responseBody<ErrorResponse>(response).details).toMatchObject({
      from: 'pending',
      to: 'delivered',
    });
  });

  it('idempotency conflicts return the 409 error contract', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('contract-idempotency');
    const product = harness.productFixture(companyId);
    harness.catalogStub.registerProduct(companySlug, product);

    const first = await request(harness.app)
      .post('/')
      .set('Idempotency-Key', 'contract-conflict-key')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id));
    expect(first.status).toBe(201);

    const response = await request(harness.app)
      .post('/')
      .set('Idempotency-Key', 'contract-conflict-key')
      .send(
        harness.createOrderBody(companySlug, product.slug ?? product.id, {
          items: [{ productRef: product.slug ?? product.id, quantity: 3 }],
        }),
      );

    expect(response.status).toBe(409);
    assertJsonResponse(response);
    assertErrorContract(response, 'idempotency_conflict', true);
  });

  it('out-of-stock checkout returns the 409 availability error contract', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('contract-out-of-stock');
    const product = harness.productFixture(companyId, { stock: 0 });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id, {
        items: [{ productRef: product.slug ?? product.id, quantity: 1 }],
      }));

    expect(response.status).toBe(409);
    assertJsonResponse(response);
    assertErrorContract(response, 'out_of_stock', true);
    expect(harness.responseBody<ErrorResponse>(response).details).toMatchObject({
      productId: product.id,
      requestedQuantity: 1,
      availableStock: 0,
    });
  });

  it('catalog unavailability returns the 503 error contract', async () => {
    const companySlug = harness.uniqueSlug('contract-catalog-down');
    harness.catalogStub.registerFailure(companySlug, 'temporarily-down', 503);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, 'temporarily-down'));

    expect(response.status).toBe(503);
    assertJsonResponse(response);
    assertErrorContract(response, 'catalog_unavailable', true);
  });

  it('malformed catalog product data returns the 502 error contract', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('contract-bad-catalog');
    const product = harness.productFixture(companyId, { priceCurrency: 'usd' });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id));

    expect(response.status).toBe(502);
    assertJsonResponse(response);
    assertErrorContract(response, 'bad_catalog_response', true);
  });

  it('public checkout rate limiting returns 429 with Retry-After', async () => {
    const companySlug = harness.uniqueSlug('contract-rate-limit');
    const body = { companySlug, customer: { email: 'buyer@example.com' }, items: [] };

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await request(harness.app).post('/').send(body);
      expect(response.status).toBe(400);
    }

    const limited = await request(harness.app).post('/').send(body);
    expect(limited.status).toBe(429);
    assertJsonResponse(limited);
    assertResponseRequestIdHeader(limited);
    expect(limited.headers['retry-after']).toMatch(/^\d+$/);
    const responseBody = harness.responseBody<ErrorResponse>(limited);
    expect(Object.keys(responseBody).sort()).toEqual(['error', 'message', 'requestId']);
    expect(responseBody).toMatchObject({ error: 'rate_limited', message: 'too many requests' });
  });

  it('keeps documented OpenAPI paths and response codes aligned with tested endpoints', async () => {
    const response = await request(harness.app).get('/docs.json');
    expect(response.status).toBe(200);
    assertJsonResponse(response);
    assertResponseRequestIdHeader(response);

    const spec = asRecord(response.body, 'openapi spec');
    expect(spec.openapi).toBe('3.0.3');
    expectResponses(spec, '/health', 'get', ['200']);
    expectResponses(spec, '/ready', 'get', ['200', '503']);
    expectResponses(spec, '/', 'post', ['201', '400', '404', '409', '429', '502', '503']);
    expectResponses(spec, '/', 'get', ['200', '400', '401', '403', '429', '503']);
    expectResponses(spec, '/{id}', 'get', ['200', '400', '401', '403', '404', '429']);
    expectResponses(spec, '/{id}/status', 'patch', ['200', '400', '401', '403', '404', '409', '429']);
  });

  it('GET /docs serves the public Swagger UI HTML', async () => {
    const response = await request(harness.app).get('/docs').redirects(1);

    expect(response.status).toBe(200);
    expect(String(response.headers['content-type'])).toContain('text/html');
    assertResponseRequestIdHeader(response);
    expect(response.text).toContain('Swagger UI');
  });
});

function assertOrderContract(order: OrderResponse | undefined): asserts order is OrderResponse {
  expect(order).toBeDefined();
  if (!order) {
    throw new Error('expected order response');
  }
  expect(order).toEqual(
    expect.objectContaining({
      orderId: expect.any(String),
      orderNumber: expect.stringMatching(/^ORD-\d{4}-\d{6,}$/),
      companyId: expect.any(String),
      status: expect.any(String),
      customer: expect.any(Object),
      items: expect.any(Array),
      total: expect.objectContaining({ amount: expect.any(Number), currency: expect.any(String) }),
      inventoryStatus: expect.any(String),
      payment: expect.objectContaining({ status: expect.any(String) }),
      refundRequired: expect.any(Boolean),
      refundStatus: expect.any(String),
      statusHistory: expect.any(Array),
      timeline: expect.any(Array),
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    }),
  );
  const record = order as unknown as JsonRecord;
  expect(record.idempotencyKey).toBeUndefined();
  expect(record.requestHash).toBeUndefined();
  expect(record._id).toBeUndefined();
  expect(record.__v).toBeUndefined();
  expectRawCatalogFieldsExcluded(record);

  const item = order.items[0];
  expect(item).toEqual(
    expect.objectContaining({
      productId: expect.any(String),
      sku: expect.any(String),
      name: expect.any(String),
      quantity: expect.any(Number),
      unitPrice: expect.objectContaining({ amount: expect.any(Number), currency: expect.any(String) }),
      lineTotal: expect.objectContaining({ amount: expect.any(Number), currency: expect.any(String) }),
      imageUrl: expect.any(String),
      snapshotAt: expect.any(String),
      catalogUpdatedAt: expect.any(String),
    }),
  );
  expectCommercialSnapshotExclusions(item);
}

function expectCommercialSnapshotExclusions(item: object | undefined): void {
  expect(item).toBeDefined();
  const record = item as JsonRecord;
  expect(record.stockTrackingEnabled).toBeUndefined();
  expect(record.catalogStock).toBeUndefined();
  expectRawCatalogFieldsExcluded(record);
}

function expectRawCatalogFieldsExcluded(record: JsonRecord): void {
  expect(record.productAttributes).toBeUndefined();
  expect(record.categories).toBeUndefined();
  expect(record.categoryIds).toBeUndefined();
  expect(record.brand).toBeUndefined();
  expect(record.description).toBeUndefined();
  expect(record.shortDescription).toBeUndefined();
  expect(record.tags).toBeUndefined();
  expect(record.searchKeywords).toBeUndefined();
  expect(record.seoTitle).toBeUndefined();
  expect(record.seoDescription).toBeUndefined();
}

function assertJsonResponse(response: { headers: Record<string, string | string[] | undefined> }): void {
  expect(String(response.headers['content-type'])).toContain('application/json');
}

function assertResponseRequestIdHeader(response: { headers: Record<string, string | string[] | undefined> }): void {
  expect(response.headers['x-request-id']).toEqual(expect.any(String));
}

function assertErrorContract(response: { body: unknown; headers: Record<string, string | string[] | undefined> }, error: string, expectBodyRequestId: boolean): void {
  assertResponseRequestIdHeader(response);
  const body = harness.responseBody<ErrorResponse>(response);
  expect(body.error).toBe(error);
  expect(body.message).toEqual(expect.any(String));
  if (expectBodyRequestId) {
    expect(body.requestId).toEqual(response.headers['x-request-id']);
  }
}

function expectResponses(spec: JsonRecord, path: string, method: string, statusCodes: readonly string[]): void {
  const paths = asRecord(spec.paths, 'openapi paths');
  const pathItem = asRecord(paths[path], `openapi path ${path}`);
  const operation = asRecord(pathItem[method], `openapi ${method.toUpperCase()} ${path}`);
  const responses = asRecord(operation.responses, `openapi responses ${method.toUpperCase()} ${path}`);
  for (const statusCode of statusCodes) {
    expect(responses[statusCode]).toBeDefined();
  }
}

function asRecord(value: unknown, label: string): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value as JsonRecord;
}
