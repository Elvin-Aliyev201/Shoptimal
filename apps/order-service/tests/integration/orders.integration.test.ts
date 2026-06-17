import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  type ErrorResponse,
  type ListOrdersResponse,
  type OrderResponse,
  setupOrderServiceTestHarness,
} from '../support/order-service-test-harness.js';

interface PersistedOrder {
  idempotencyKey?: string;
  requestHash?: string;
  orderNumber?: string;
  companyId: string;
  status: string;
  customer?: {
    email?: string;
    normalizedEmail?: string;
  };
  items: Array<{
    productId: string;
    variantId?: string;
    sku: string;
    name: string;
    slug?: string;
    unitPrice: { amount: number; currency: string };
    lineTotal: { amount: number; currency: string };
    imageUrl?: string;
    variantOptions?: Record<string, string | number | boolean>;
    catalogUpdatedAt?: Date;
  }>;
  payment: { status: string };
  inventoryStatus: string;
  refundRequired: boolean;
  refundStatus: string;
  statusHistory: Array<{ from: string; to: string; reason?: string }>;
  timeline: Array<{ type: string }>;
}

const harness = setupOrderServiceTestHarness();

describe('order-service integration', () => {
  it('creates and persists a valid public checkout order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('checkout');
    const product = harness.productFixture(companyId, {
      priceAmount: 1299,
      images: [
        { url: 'https://example.com/product-gallery.jpg', isPrimary: false, position: 0 },
        { url: 'https://example.com/product-primary.jpg', isPrimary: true, position: 1 },
      ],
    });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .set('Idempotency-Key', 'create-valid-order')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id));

    expect(response.status).toBe(201);
    const order = harness.responseBody<OrderResponse>(response);
    expect(order.companyId).toBe(companyId);
    expect(order.orderId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(order.orderNumber).toMatch(/^ORD-\d{4}-\d{6,}$/);
    expect(order.status).toBe('pending');
    expect(order.total).toEqual({ amount: 2598, currency: 'USD' });
    expect(order.payment.status).toBe('unpaid');
    expect(order.inventoryStatus).toBe('pending');
    expect(order.customer?.normalizedEmail).toBe('buyer@example.com');
    expect(order.timeline.map((event) => event.type)).toEqual(['order_created', 'inventory_status_changed']);
    expect(order.statusHistory).toEqual([]);
    const responseItem = harness.firstItem(order.items);
    expect(responseItem.productId).toBe(product.id);
    expect(responseItem.sku).toBe(product.sku);
    expect(responseItem.slug).toBe(product.slug);
    expect(responseItem.name).toBe(product.name);
    expect(responseItem.imageUrl).toBe('https://example.com/product-primary.jpg');
    expect(responseItem.unitPrice).toEqual({ amount: 1299, currency: 'USD' });
    expect(responseItem.lineTotal).toEqual({ amount: 2598, currency: 'USD' });
    expect(responseItem.snapshotAt).toEqual(expect.any(String));
    expect(responseItem.catalogUpdatedAt).toBe('2026-01-01T00:00:00.000Z');
    expectCommercialSnapshotExclusions(responseItem);

    const responseRecord = order as unknown as Record<string, unknown>;
    expect(responseRecord.idempotencyKey).toBeUndefined();
    expect(responseRecord.requestHash).toBeUndefined();
    expectRawCatalogFieldsExcluded(responseRecord);

    const persisted = await harness.persistedOrder<PersistedOrder>(order.orderId);
    expect(persisted.idempotencyKey).toBe('create-valid-order');
    expect(persisted.requestHash).toMatch(/^[a-f0-9]{64}$/);
    expect(persisted.customer?.email).toBe('buyer@example.com');
    expect(persisted.customer?.normalizedEmail).toBe('buyer@example.com');
    expect(persisted.orderNumber).toBe(order.orderNumber);
    expect(persisted.payment.status).toBe('unpaid');
    expect(persisted.inventoryStatus).toBe('pending');
    expect(persisted.statusHistory).toEqual([]);
    expect(persisted.timeline.map((event) => event.type)).toEqual(['order_created', 'inventory_status_changed']);

    const item = harness.firstItem(persisted.items);
    expect(item.productId).toBe(product.id);
    expect(item.sku).toBe(product.sku);
    expect(item.slug).toBe(product.slug);
    expect(item.name).toBe(product.name);
    expect(item.imageUrl).toBe('https://example.com/product-primary.jpg');
    expect(item.catalogUpdatedAt?.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(item.unitPrice).toEqual({ amount: 1299, currency: 'USD' });
    expect(item.lineTotal).toEqual({ amount: 2598, currency: 'USD' });
    expectCommercialSnapshotExclusions(item);
  });

  it('uses selected variant catalog values for order item snapshots and totals', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('variant-checkout');
    const variantId = randomUUID();
    const product = harness.productFixture(companyId, {
      sku: 'BASE-SKU',
      priceAmount: 9999,
      stock: 50,
      hasVariants: true,
      variationAxes: ['color', 'size'],
      images: [{ url: 'https://example.com/base.jpg', isPrimary: true }],
      updatedAt: '2026-01-01T00:00:00.000Z',
      variants: [
        {
          id: variantId,
          sku: 'VARIANT-BLACK-M',
          priceAmount: 2500,
          priceCurrency: 'USD',
          stock: 4,
          options: { color: 'black', size: 'M' },
          isActive: true,
          images: [{ url: 'https://example.com/variant.jpg', isPrimary: true }],
          updatedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(
        harness.createOrderBody(companySlug, product.slug ?? product.id, {
          items: [{ productRef: product.slug ?? product.id, variantId, quantity: 3 }],
        }),
      );

    expect(response.status).toBe(201);
    const order = harness.responseBody<OrderResponse>(response);
    const responseItem = harness.firstItem(order.items);
    expect(responseItem.variantId).toBe(variantId);
    expect(responseItem.sku).toBe('VARIANT-BLACK-M');
    expect(responseItem.unitPrice).toEqual({ amount: 2500, currency: 'USD' });
    expect(responseItem.lineTotal).toEqual({ amount: 7500, currency: 'USD' });
    expect(responseItem.imageUrl).toBe('https://example.com/variant.jpg');
    expect(responseItem.variantOptions).toEqual({ color: 'black', size: 'M' });
    expect(responseItem.snapshotAt).toEqual(expect.any(String));
    expect(responseItem.catalogUpdatedAt).toBe('2026-01-02T00:00:00.000Z');
    expectCommercialSnapshotExclusions(responseItem);
    expect(order.total).toEqual({ amount: 7500, currency: 'USD' });
    expect(order.inventoryStatus).toBe('pending');

    const persisted = await harness.persistedOrder<PersistedOrder>(order.orderId);
    const item = harness.firstItem(persisted.items);
    expect(item.productId).toBe(product.id);
    expect(item.variantId).toBe(variantId);
    expect(item.sku).toBe('VARIANT-BLACK-M');
    expect(item.unitPrice).toEqual({ amount: 2500, currency: 'USD' });
    expect(item.lineTotal).toEqual({ amount: 7500, currency: 'USD' });
    expect(item.imageUrl).toBe('https://example.com/variant.jpg');
    expect(item.variantOptions).toEqual({ color: 'black', size: 'M' });
    expect(item.catalogUpdatedAt?.toISOString()).toBe('2026-01-02T00:00:00.000Z');
    expectCommercialSnapshotExclusions(item);
  });

  it('rejects invalid public checkout payloads before persistence', async () => {
    const response = await request(harness.app).post('/').send({
      companySlug: harness.uniqueSlug('invalid'),
      items: [{ productRef: 'sample-product', quantity: 1 }],
    });

    expect(response.status).toBe(400);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('validation_error');
    await harness.expectOrderCount(0);
  });

  it('rejects empty public checkout items before persistence', async () => {
    const response = await request(harness.app).post('/').send({
      companySlug: harness.uniqueSlug('empty'),
      customer: { email: 'buyer@example.com' },
      items: [],
    });

    expect(response.status).toBe(400);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('validation_error');
    await harness.expectOrderCount(0);
  });

  it('rejects client-supplied price fields instead of trusting checkout input', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('client-price');
    const product = harness.productFixture(companyId);
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send({
        ...harness.createOrderBody(companySlug, product.slug ?? product.id),
        total: { amount: 1, currency: 'USD' },
        items: [{ productRef: product.slug ?? product.id, quantity: 1, priceAmount: 1, priceCurrency: 'USD' }],
      });

    expect(response.status).toBe(400);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('validation_error');
    await harness.expectOrderCount(0);
  });

  it('maps missing catalog products without creating an order', async () => {
    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(harness.uniqueSlug('missing'), 'missing-product'));

    expect(response.status).toBe(404);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('not_found');
    await harness.expectOrderCount(0);
  });

  it('rejects inactive catalog products without creating an order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('inactive');
    const product = harness.productFixture(companyId, { isActive: false });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id));

    expect(response.status).toBe(400);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('inactive_product');
    await harness.expectOrderCount(0);
  });

  it('rejects out-of-stock catalog products without creating an order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('out-of-stock');
    const product = harness.productFixture(companyId, { stock: 0 });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id, {
        items: [{ productRef: product.slug ?? product.id, quantity: 1 }],
      }));

    expect(response.status).toBe(409);
    const body = harness.responseBody<ErrorResponse>(response);
    expect(body.error).toBe('out_of_stock');
    expect(body.details).toMatchObject({ productId: product.id, requestedQuantity: 1, availableStock: 0 });
    await harness.expectOrderCount(0);
  });

  it('rejects catalog products with insufficient stock without creating an order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('insufficient-stock');
    const product = harness.productFixture(companyId, { stock: 2 });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id, {
        items: [{ productRef: product.slug ?? product.id, quantity: 3 }],
      }));

    expect(response.status).toBe(409);
    const body = harness.responseBody<ErrorResponse>(response);
    expect(body.error).toBe('insufficient_stock');
    expect(body.details).toMatchObject({ productId: product.id, requestedQuantity: 3, availableStock: 2 });
    await harness.expectOrderCount(0);
  });

  it('rejects duplicate product lines whose cumulative quantity exceeds stock', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('cumulative-stock');
    const product = harness.productFixture(companyId, { stock: 3 });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id, {
        items: [
          { productRef: product.slug ?? product.id, quantity: 2 },
          { productRef: product.slug ?? product.id, quantity: 2 },
        ],
      }));

    expect(response.status).toBe(409);
    const body = harness.responseBody<ErrorResponse>(response);
    expect(body.error).toBe('insufficient_stock');
    expect(body.details).toMatchObject({ productId: product.id, requestedQuantity: 4, availableStock: 3 });
    await harness.expectOrderCount(0);
  });

  it('maps catalog unavailability without creating an order', async () => {
    const companySlug = harness.uniqueSlug('unavailable');
    harness.catalogStub.registerFailure(companySlug, 'temporarily-down', 503);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, 'temporarily-down'));

    expect(response.status).toBe(503);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('catalog_unavailable');
    await harness.expectOrderCount(0);
  });

  it('rejects malformed catalog currency without creating an order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('bad-currency');
    const product = harness.productFixture(companyId, { priceCurrency: 'usd' });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id));

    expect(response.status).toBe(502);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('bad_catalog_response');
    await harness.expectOrderCount(0);
  });

  it('rejects mixed currency orders without creating an order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('mixed-currency');
    const usdProduct = harness.productFixture(companyId, { slug: harness.uniqueSlug('usd'), priceCurrency: 'USD' });
    const eurProduct = harness.productFixture(companyId, { slug: harness.uniqueSlug('eur'), priceCurrency: 'EUR' });
    harness.catalogStub.registerProduct(companySlug, usdProduct);
    harness.catalogStub.registerProduct(companySlug, eurProduct);

    const response = await request(harness.app)
      .post('/')
      .send(
        harness.createOrderBody(companySlug, usdProduct.slug ?? usdProduct.id, {
          items: [
            { productRef: usdProduct.slug ?? usdProduct.id, quantity: 1 },
            { productRef: eurProduct.slug ?? eurProduct.id, quantity: 1 },
          ],
        }),
      );

    expect(response.status).toBe(400);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('mixed_currency');
    await harness.expectOrderCount(0);
  });

  it('rejects invalid variant selections without creating an order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('invalid-variant');
    const product = harness.productFixture(companyId, {
      hasVariants: true,
      variants: [
        {
          id: randomUUID(),
          sku: 'VALID-VARIANT',
          priceAmount: 1500,
          priceCurrency: 'USD',
          stock: 5,
          options: { color: 'black' },
          isActive: true,
          images: [],
        },
      ],
    });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id, {
        items: [{ productRef: product.slug ?? product.id, variantId: randomUUID(), quantity: 1 }],
      }));

    expect(response.status).toBe(404);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('not_found');
    await harness.expectOrderCount(0);
  });

  it('rejects selected variants with insufficient stock without creating an order', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('variant-insufficient-stock');
    const variantId = randomUUID();
    const product = harness.productFixture(companyId, {
      hasVariants: true,
      stock: 100,
      variants: [
        {
          id: variantId,
          sku: 'LIMITED-VARIANT',
          priceAmount: 1500,
          priceCurrency: 'USD',
          stock: 1,
          options: { color: 'black' },
          isActive: true,
          images: [],
        },
      ],
    });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id, {
        items: [{ productRef: product.slug ?? product.id, variantId, quantity: 2 }],
      }));

    expect(response.status).toBe(409);
    const body = harness.responseBody<ErrorResponse>(response);
    expect(body.error).toBe('insufficient_stock');
    expect(body.details).toMatchObject({
      productId: product.id,
      variantId,
      requestedQuantity: 2,
      availableStock: 1,
    });
    await harness.expectOrderCount(0);
  });

  it('does not fall back to product stock when selected variant stock is absent', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('variant-no-stock');
    const variantId = randomUUID();
    const product = harness.productFixture(companyId, {
      hasVariants: true,
      stock: 0,
      variants: [
        {
          id: variantId,
          sku: 'NO-STOCK-METADATA-VARIANT',
          priceAmount: 1500,
          priceCurrency: 'USD',
          options: { color: 'black' },
          isActive: true,
          images: [],
        },
      ],
    });
    harness.catalogStub.registerProduct(companySlug, product);

    const response = await request(harness.app)
      .post('/')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id, {
        items: [{ productRef: product.slug ?? product.id, variantId, quantity: 2 }],
      }));

    expect(response.status).toBe(201);
    const order = harness.responseBody<OrderResponse>(response);
    expect(order.total).toEqual({ amount: 3000, currency: 'USD' });
    expect(order.inventoryStatus).toBe('not_required');
  });

  it('replays duplicate idempotent checkout requests with the same payload', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('idempotent-replay');
    const product = harness.productFixture(companyId);
    harness.catalogStub.registerProduct(companySlug, product);
    const body = harness.createOrderBody(companySlug, product.slug ?? product.id);

    const first = await request(harness.app).post('/').set('Idempotency-Key', 'replay-key').send(body);
    const second = await request(harness.app).post('/').set('Idempotency-Key', 'replay-key').send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    const firstOrder = harness.responseBody<OrderResponse>(first);
    const secondOrder = harness.responseBody<OrderResponse>(second);
    expect(secondOrder.orderId).toBe(firstOrder.orderId);
    expect(secondOrder.orderNumber).toBe(firstOrder.orderNumber);
    await harness.expectOrderCount(1);
  });

  it('rejects duplicate idempotency keys with different payloads', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('idempotent-conflict');
    const product = harness.productFixture(companyId);
    harness.catalogStub.registerProduct(companySlug, product);

    const first = await request(harness.app)
      .post('/')
      .set('Idempotency-Key', 'conflict-key')
      .send(harness.createOrderBody(companySlug, product.slug ?? product.id));
    const second = await request(harness.app)
      .post('/')
      .set('Idempotency-Key', 'conflict-key')
      .send(
        harness.createOrderBody(companySlug, product.slug ?? product.id, {
          items: [{ productRef: product.slug ?? product.id, quantity: 3 }],
        }),
      );

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(harness.responseBody<ErrorResponse>(second).error).toBe('idempotency_conflict');
    await harness.expectOrderCount(1);
  });

  it('recovers concurrent idempotent checkout races without duplicate orders', async () => {
    const companyId = randomUUID();
    const companySlug = harness.uniqueSlug('idempotent-race');
    const product = harness.productFixture(companyId);
    harness.catalogStub.registerProduct(companySlug, product);
    const body = harness.createOrderBody(companySlug, product.slug ?? product.id);

    const responses = await Promise.all([
      request(harness.app).post('/').set('Idempotency-Key', 'race-key').send(body),
      request(harness.app).post('/').set('Idempotency-Key', 'race-key').send(body),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
    const orderIds = new Set(responses.map((response) => harness.responseBody<OrderResponse>(response).orderId));
    expect(orderIds.size).toBe(1);
    expect(await harness.OrderModel.countDocuments({ companyId, idempotencyKey: 'race-key' }).exec()).toBe(1);
  });

  it('requires auth for protected order management endpoints', async () => {
    const orderId = randomUUID();

    expect((await request(harness.app).get('/')).status).toBe(401);
    expect((await request(harness.app).get(`/${orderId}`)).status).toBe(401);
    expect((await request(harness.app).patch(`/${orderId}/status`).send({ status: 'confirmed' })).status).toBe(401);
  });

  it('scopes protected list, detail, and update endpoints by token companyId', async () => {
    const { order } = await harness.createCheckout();
    const otherCompanyToken = harness.companyToken(randomUUID());

    const listResponse = await request(harness.app).get('/').set('Authorization', `Bearer ${otherCompanyToken}`);
    expect(listResponse.status).toBe(200);
    expect(harness.responseBody<ListOrdersResponse>(listResponse).items).toEqual([]);

    const getResponse = await request(harness.app).get(`/${order.orderId}`).set('Authorization', `Bearer ${otherCompanyToken}`);
    expect(getResponse.status).toBe(404);

    const patchResponse = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${otherCompanyToken}`)
      .send({ status: 'confirmed' });
    expect(patchResponse.status).toBe(404);
  });

  it('updates a valid status transition and persists status history plus timeline', async () => {
    const { order, companyId } = await harness.createCheckout();
    const token = harness.companyToken(companyId);

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'confirmed', reason: 'accepted' });

    expect(response.status).toBe(200);
    const updated = harness.responseBody<OrderResponse>(response);
    expect(updated.status).toBe('confirmed');
    expect(updated.statusHistory).toHaveLength(1);
    expect(updated.statusHistory?.[0]).toMatchObject({ from: 'pending', to: 'confirmed', reason: 'accepted' });
    expect(updated.timeline.map((event) => event.type)).toContain('status_changed');

    const persisted = await harness.persistedOrder<PersistedOrder>(order.orderId);
    expect(persisted.status).toBe('confirmed');
    expect(persisted.statusHistory).toHaveLength(1);
    expect(persisted.timeline.map((event) => event.type)).toContain('status_changed');
  });

  it('rejects invalid status transitions', async () => {
    const { order, companyId } = await harness.createCheckout();

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`)
      .send({ status: 'delivered' });

    expect(response.status).toBe(400);
    expect(harness.responseBody<ErrorResponse>(response).error).toBe('invalid_status_transition');
  });

  it('rejects marking an order paid while payment status is unpaid', async () => {
    const { order, companyId } = await harness.createCheckout();
    const token = harness.companyToken(companyId);

    const confirmResponse = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'confirmed' });
    expect(confirmResponse.status).toBe(200);

    const paidResponse = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'paid' });

    expect(paidResponse.status).toBe(400);
    expect(harness.responseBody<ErrorResponse>(paidResponse).error).toBe('payment_required');
  });

  it('cancels a paid order with refund readiness and audit trail metadata', async () => {
    const { order, companyId } = await harness.createCheckout();
    await harness.OrderModel.updateOne(
      { orderId: order.orderId },
      { $set: { status: 'paid', 'payment.status': 'paid', 'payment.paidAt': new Date() } },
    ).exec();

    const response = await request(harness.app)
      .patch(`/${order.orderId}/status`)
      .set('Authorization', `Bearer ${harness.companyToken(companyId)}`)
      .send({ status: 'cancelled', reason: 'buyer requested cancellation', cancellationType: 'customer_request' });

    expect(response.status).toBe(200);
    const cancelled = harness.responseBody<OrderResponse>(response);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancellationReason).toBe('buyer requested cancellation');
    expect(cancelled.cancellationType).toBe('customer_request');
    expect(cancelled.refundRequired).toBe(true);
    expect(cancelled.refundStatus).toBe('pending');
    expect(cancelled.statusHistory?.[0]).toMatchObject({ from: 'paid', to: 'cancelled' });
    expect(cancelled.timeline.map((event) => event.type)).toEqual(
      expect.arrayContaining(['status_changed', 'cancelled', 'refund_required']),
    );

    const persisted = await harness.persistedOrder<PersistedOrder>(order.orderId);
    expect(persisted.refundRequired).toBe(true);
    expect(persisted.refundStatus).toBe('pending');
    expect(persisted.timeline.map((event) => event.type)).toEqual(
      expect.arrayContaining(['status_changed', 'cancelled', 'refund_required']),
    );
  });
});

function expectCommercialSnapshotExclusions(item: object): void {
  const record = item as Record<string, unknown>;
  expect(record.stockTrackingEnabled).toBeUndefined();
  expect(record.catalogStock).toBeUndefined();
  expectRawCatalogFieldsExcluded(record);
}

function expectRawCatalogFieldsExcluded(record: Record<string, unknown>): void {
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
