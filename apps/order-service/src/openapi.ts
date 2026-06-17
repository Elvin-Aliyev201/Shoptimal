import type { Application } from 'express';
import swaggerUi from 'swagger-ui-express';

const orderExample = {
  orderId: '2d2c32c4-73c7-4a9f-a49f-9f25fd61c7c1',
  orderNumber: 'ORD-2026-000001',
  companyId: '7b76ef2e-22be-4a34-8b5f-0f9de0c4d7c0',
  status: 'pending',
  inventoryStatus: 'pending',
  inventoryCheckedAt: '2026-05-26T10:00:00.000Z',
  customer: {
    name: 'Aysel Aliyeva',
    email: 'aysel@example.com',
    normalizedEmail: 'aysel@example.com',
    phone: '+994501234567',
    normalizedPhone: '+994501234567',
  },
  items: [
    {
      productId: '7e3d0605-7b82-4568-82f0-8c8cde8c1546',
      variantId: '5d2fbe73-2f13-4057-a78e-03de4f437cb0',
      sku: 'IPHONE-15-BLACK-128',
      name: 'iPhone 15',
      slug: 'iphone-15',
      quantity: 1,
      unitPrice: { amount: 129900, currency: 'AZN' },
      lineTotal: { amount: 129900, currency: 'AZN' },
      imageUrl: 'https://cdn.example.com/products/iphone-15.jpg',
      variantOptions: { color: 'black', storage: '128GB' },
      snapshotAt: '2026-05-26T10:00:00.000Z',
      catalogUpdatedAt: '2026-05-25T14:20:00.000Z',
    },
  ],
  total: { amount: 129900, currency: 'AZN' },
  payment: { status: 'unpaid' },
  refundRequired: false,
  refundStatus: 'not_required',
  statusHistory: [],
  timeline: [
    {
      type: 'order_created',
      message: 'Order created',
      createdAt: '2026-05-26T10:00:00.000Z',
      actorType: 'customer',
      metadata: { orderNumber: 'ORD-2026-000001' },
    },
    {
      type: 'inventory_status_changed',
      message: 'Inventory status set to pending',
      createdAt: '2026-05-26T10:00:00.000Z',
      actorType: 'system',
      metadata: { to: 'pending' },
    },
  ],
  source: 'storefront',
  shippingAddress: 'Baku, Azerbaijan',
  createdAt: '2026-05-26T10:00:00.000Z',
  updatedAt: '2026-05-26T10:00:00.000Z',
};

const errorContent = {
  'application/json': {
    schema: { $ref: '#/components/schemas/Error' },
  },
};

const rateLimitContent = {
  'application/json': {
    schema: { $ref: '#/components/schemas/Error' },
    example: {
      error: 'rate_limited',
      message: 'too many requests',
      requestId: '7b2f8e86-2a7e-4e32-bb2e-6fdc25b8efdf',
    },
  },
};

const requestIdParameter = {
  name: 'X-Request-Id',
  in: 'header',
  required: false,
  schema: {
    type: 'string',
    maxLength: 128,
    pattern: '^[A-Za-z0-9._~:-]+$',
  },
  description:
    'Optional client-provided trace id. Unsafe values are ignored and replaced with a generated id. Every response includes X-Request-Id.',
};

export const spec = {
  openapi: '3.0.3' as const,
  info: {
    title: 'Shoptimal - order',
    version: '0.0.0',
    description:
      'Orders and one-click buy. Calls catalog-service for product details. Phase 21 applies per-process in-memory rate limits in order-service; distributed production should use a shared store such as Redis or gateway-level rate limiting. Clients may send X-Request-Id; order-service returns X-Request-Id on every response and includes requestId in error bodies.',
  },
  tags: [{ name: 'orders' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Money: {
        type: 'object',
        required: ['amount', 'currency'],
        properties: {
          amount: { type: 'integer', minimum: 0, description: 'Integer minor units.' },
          currency: { type: 'string', pattern: '^[A-Z]{3}$', example: 'AZN' },
        },
      },
      Customer: {
        type: 'object',
        additionalProperties: false,
        anyOf: [{ required: ['email'] }, { required: ['phone'] }],
        properties: {
          userId: { type: 'string', format: 'uuid' },
          name: { type: 'string', maxLength: 160 },
          email: { type: 'string', format: 'email' },
          normalizedEmail: { type: 'string', format: 'email', readOnly: true },
          phone: {
            type: 'string',
            maxLength: 40,
            pattern: '^\\+?[0-9][0-9 ()\\-./]{5,39}$',
          },
          normalizedPhone: { type: 'string', maxLength: 40, readOnly: true },
        },
      },
      CreateOrderCustomer: {
        type: 'object',
        additionalProperties: false,
        anyOf: [{ required: ['email'] }, { required: ['phone'] }],
        properties: {
          userId: { type: 'string', format: 'uuid' },
          name: { type: 'string', maxLength: 160 },
          email: { type: 'string', format: 'email', description: 'Trimmed and stored lowercase.' },
          phone: {
            type: 'string',
            maxLength: 40,
            pattern: '^\\+?[0-9][0-9 ()\\-./]{5,39}$',
            description: 'Trimmed and stored with a deterministic normalizedPhone snapshot.',
          },
        },
      },
      CreateOrderItem: {
        type: 'object',
        required: ['productRef', 'quantity'],
        properties: {
          productRef: {
            type: 'string',
            description: 'Catalog product slug or id under the provided company slug.',
            example: 'iphone-15',
          },
          variantId: { type: 'string', format: 'uuid', description: 'Required when the product has variants.' },
          quantity: { type: 'integer', minimum: 1, example: 1 },
        },
      },
      CreateOrderRequest: {
        type: 'object',
        required: ['companySlug', 'customer', 'items'],
        properties: {
          companySlug: { type: 'string', example: 'acme-store' },
          companyId: {
            type: 'string',
            format: 'uuid',
            description: 'Optional tenant guard; if provided, catalog products must belong to this company.',
          },
          customer: { $ref: '#/components/schemas/Customer' },
          items: {
            type: 'array',
            minItems: 1,
            items: { $ref: '#/components/schemas/CreateOrderItem' },
          },
          source: { type: 'string', maxLength: 80, example: 'storefront' },
          shippingAddress: { type: 'string', maxLength: 1000, example: 'Baku, Azerbaijan' },
        },
      },
      OrderItem: {
        type: 'object',
        required: ['productId', 'sku', 'name', 'quantity', 'unitPrice', 'lineTotal'],
        properties: {
          productId: { type: 'string', format: 'uuid' },
          variantId: { type: 'string', format: 'uuid' },
          sku: { type: 'string', maxLength: 80 },
          name: { type: 'string', maxLength: 240 },
          slug: { type: 'string', maxLength: 120 },
          quantity: { type: 'integer', minimum: 1 },
          unitPrice: { $ref: '#/components/schemas/Money' },
          lineTotal: { $ref: '#/components/schemas/Money' },
          imageUrl: { type: 'string', format: 'uri' },
          variantOptions: {
            type: 'object',
            additionalProperties: {
              oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
            },
            description: 'Flat snapshot of selected variant options from catalog-service when a variant is used.',
          },
          stockTrackingEnabled: {
            type: 'boolean',
            description:
              'Optional legacy/future tracking flag. The current catalog product detail response does not expose this field, so new order snapshots do not populate it.',
          },
          snapshotAt: {
            type: 'string',
            format: 'date-time',
            description: 'Time when order-service captured this item snapshot. Present for newly created orders.',
          },
          catalogUpdatedAt: {
            type: 'string',
            format: 'date-time',
            description:
              'Latest catalog updatedAt timestamp available from the product and selected variant at snapshot time.',
          },
        },
      },
      StatusHistoryEntry: {
        type: 'object',
        required: ['from', 'to', 'changedAt'],
        properties: {
          from: {
            type: 'string',
            enum: ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'],
          },
          to: {
            type: 'string',
            enum: ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'],
          },
          changedAt: { type: 'string', format: 'date-time' },
          reason: { type: 'string', maxLength: 500 },
          changedBy: { type: 'string', maxLength: 160 },
        },
      },
      Payment: {
        type: 'object',
        required: ['status'],
        properties: {
          status: {
            type: 'string',
            enum: ['unpaid', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded'],
            description:
              'Payment lifecycle state. Phase 16 stores this state but does not integrate a provider, webhook, or refund API.',
          },
          method: { type: 'string', maxLength: 80 },
          provider: { type: 'string', maxLength: 80 },
          providerPaymentId: { type: 'string', maxLength: 160 },
          paidAt: { type: 'string', format: 'date-time' },
          failedAt: { type: 'string', format: 'date-time' },
          refundedAt: { type: 'string', format: 'date-time' },
        },
      },
      TimelineEvent: {
        type: 'object',
        required: ['type', 'message', 'createdAt'],
        properties: {
          type: {
            type: 'string',
            enum: [
              'order_created',
              'status_changed',
              'payment_status_changed',
              'cancelled',
              'refund_required',
              'inventory_status_changed',
            ],
          },
          message: {
            type: 'string',
            maxLength: 500,
            description: 'Short human-readable audit message.',
          },
          createdAt: { type: 'string', format: 'date-time' },
          actorType: {
            type: 'string',
            enum: ['customer', 'company', 'system'],
          },
          actorId: {
            type: 'string',
            maxLength: 160,
            description: 'Actor id when available. Public order creation does not include customer PII here.',
          },
          metadata: {
            type: 'object',
            additionalProperties: {
              oneOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'null' }],
            },
            description:
              'Small safe metadata only, such as status values, orderNumber, cancellationType, refundStatus, or booleans. Not an external event bus payload.',
          },
        },
      },
      Order: {
        type: 'object',
        required: [
          'orderId',
          'companyId',
          'status',
          'inventoryStatus',
          'payment',
          'refundRequired',
          'refundStatus',
          'items',
          'total',
          'createdAt',
          'updatedAt',
          'timeline',
        ],
        properties: {
          orderId: { type: 'string', format: 'uuid', description: 'Public order id.' },
          orderNumber: {
            type: 'string',
            pattern: '^ORD-\\d{4}-\\d{6,}$',
            description: 'Human-friendly business identifier for newly created orders.',
            example: 'ORD-2026-000001',
          },
          companyId: { type: 'string', format: 'uuid' },
          status: {
            type: 'string',
            enum: ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'],
          },
          inventoryStatus: {
            type: 'string',
            enum: ['not_required', 'pending', 'reserved', 'failed', 'released'],
            description:
              'Order-level inventory reservation state. Phase 15 only sets pending or not_required; it does not reserve, release, or decrement stock.',
          },
          inventoryReservationId: {
            type: 'string',
            maxLength: 160,
            description: 'Future inventory reservation identifier. Not set by Phase 15 order creation.',
          },
          inventoryCheckedAt: {
            type: 'string',
            format: 'date-time',
            description:
              'Time order-service evaluated catalog inventory metadata. Current catalog exposes stock but no stable stock-tracking flag.',
          },
          inventoryFailureReason: {
            type: 'string',
            maxLength: 500,
            description: 'Future reservation failure reason. Not set by Phase 15 order creation.',
          },
          customer: { $ref: '#/components/schemas/CreateOrderCustomer' },
          items: { type: 'array', items: { $ref: '#/components/schemas/OrderItem' } },
          total: { $ref: '#/components/schemas/Money' },
          payment: { $ref: '#/components/schemas/Payment' },
          cancelledAt: {
            type: 'string',
            format: 'date-time',
            description: 'Time the order was cancelled. Present only after cancellation.',
          },
          cancelledBy: {
            type: 'string',
            maxLength: 160,
            description: 'Actor id that cancelled the order when available from authenticated context.',
          },
          cancellationReason: {
            type: 'string',
            maxLength: 500,
            description: 'Human-readable cancellation reason from the status update request.',
          },
          cancellationType: {
            type: 'string',
            enum: ['customer_request', 'company_action', 'system'],
            description: 'Cancellation origin. Defaults to company_action for authenticated company updates.',
          },
          refundRequired: {
            type: 'boolean',
            description:
              'True when a cancelled order had payment.status=paid and requires future refund processing.',
          },
          refundStatus: {
            type: 'string',
            enum: ['not_required', 'pending', 'refunded', 'failed'],
            description:
              'Refund readiness state. Phase 17 sets paid cancellations to pending but does not call a refund provider.',
          },
          statusHistory: {
            type: 'array',
            items: { $ref: '#/components/schemas/StatusHistoryEntry' },
          },
          timeline: {
            type: 'array',
            items: { $ref: '#/components/schemas/TimelineEvent' },
            description:
              'Persisted order timeline for auditability. It complements statusHistory and is not emitted through an event broker.',
          },
          source: { type: 'string', maxLength: 80 },
          shippingAddress: { type: 'string', maxLength: 1000 },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
        },
        example: orderExample,
      },
      OrderListResponse: {
        type: 'object',
        description: 'Offset-paginated company-scoped order list. Query filters are validated and mapped server-side.',
        required: ['items', 'total', 'limit', 'offset'],
        properties: {
          items: { type: 'array', items: { $ref: '#/components/schemas/Order' } },
          total: { type: 'integer', minimum: 0, description: 'Total number of matching orders for the company.' },
          limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Applied page size.' },
          offset: { type: 'integer', minimum: 0, description: 'Applied offset.' },
        },
      },
      UpdateOrderStatusRequest: {
        type: 'object',
        description:
          'Allowed transitions: pending->confirmed->paid->shipped->delivered, pending/confirmed/paid->cancelled. Moving an order to paid also requires payment.status to already be paid. Paid cancellations mark refundStatus as pending.',
        required: ['status'],
        additionalProperties: false,
        properties: {
          status: {
            type: 'string',
            enum: ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'],
          },
          reason: { type: 'string', maxLength: 500 },
          cancellationType: {
            type: 'string',
            enum: ['customer_request', 'company_action', 'system'],
            description: 'Only used when status is cancelled. Defaults to company_action.',
          },
        },
      },
      Error: {
        type: 'object',
        required: ['error', 'message'],
        properties: {
          error: { type: 'string' },
          message: { type: 'string' },
          requestId: {
            type: 'string',
            description: 'Request trace id echoed in X-Request-Id and included on error responses.',
          },
          details: { type: 'object', nullable: true },
        },
      },
      HealthResponse: {
        type: 'object',
        required: ['ok', 'service', 'status'],
        properties: {
          ok: { type: 'boolean', example: true },
          service: { type: 'string', example: 'order-service' },
          status: { type: 'string', enum: ['alive'], example: 'alive' },
        },
      },
      ReadinessResponse: {
        type: 'object',
        required: ['ok', 'service', 'status', 'checks'],
        properties: {
          ok: { type: 'boolean' },
          service: { type: 'string', example: 'order-service' },
          status: { type: 'string', enum: ['ready', 'not_ready'] },
          checks: {
            type: 'object',
            required: ['mongo', 'config'],
            properties: {
              mongo: { type: 'string', enum: ['ok', 'failed'] },
              config: { type: 'string', enum: ['ok'] },
            },
          },
          requestId: {
            type: 'string',
            description: 'Included on not-ready responses when request tracing is available.',
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        summary: 'Liveness',
        description:
          'Lightweight process liveness check. Does not check MongoDB, catalog-service, or other external dependencies.',
        responses: {
          '200': {
            description: 'Process is alive',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/HealthResponse' },
                example: { ok: true, service: 'order-service', status: 'alive' },
              },
            },
          },
        },
      },
    },
    '/ready': {
      get: {
        summary: 'Readiness',
        description:
          'Traffic readiness check. Uses already-loaded config state and the current Mongoose connection state only; it does not query MongoDB or call catalog-service.',
        responses: {
          '200': {
            description: 'Service is ready to handle traffic',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ReadinessResponse' },
                example: {
                  ok: true,
                  service: 'order-service',
                  status: 'ready',
                  checks: { mongo: 'ok', config: 'ok' },
                },
              },
            },
          },
          '503': {
            description: 'Service is not ready to handle traffic',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/ReadinessResponse' },
                example: {
                  ok: false,
                  service: 'order-service',
                  status: 'not_ready',
                  checks: { mongo: 'failed', config: 'ok' },
                  requestId: '7b2f8e86-2a7e-4e32-bb2e-6fdc25b8efdf',
                },
              },
            },
          },
        },
      },
    },
    '/': {
      post: {
        summary: 'Create order',
        description:
          'Public unauthenticated storefront checkout. Prices are fetched from catalog-service and calculated server-side. Catalog prices must be valid integer minor units with uppercase three-letter currency codes; mixed currencies are rejected. When catalog stock is present, checkout rejects out-of-stock and insufficient-quantity items, but order-service does not reserve, release, or decrement stock. Phase 16 records payment state for future payment integration, but does not call payment providers. Phase 17 records cancellation/refund readiness without calling refund providers. Phase 18 stores an internal order timeline for auditability without using an event broker. Optionally send Idempotency-Key to safely retry the same create request.',
        tags: ['orders'],
        parameters: [
          requestIdParameter,
          {
            name: 'Idempotency-Key',
            in: 'header',
            required: false,
            schema: {
              type: 'string',
              minLength: 1,
              maxLength: 128,
              pattern: '^[A-Za-z0-9._~:-]+$',
            },
            description:
              'Optional retry key scoped to the resolved company. Reusing the same key and same payload returns the existing order.',
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateOrderRequest' },
              example: {
                companySlug: 'acme-store',
                items: [{ productRef: 'iphone-15', variantId: '5d2fbe73-2f13-4057-a78e-03de4f437cb0', quantity: 1 }],
                customer: { name: 'Aysel Aliyeva', email: 'aysel@example.com' },
                source: 'storefront',
                shippingAddress: 'Baku, Azerbaijan',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Existing order returned for an idempotent replay',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Order' },
                example: orderExample,
              },
            },
          },
          '201': {
            description: 'Order created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Order' },
                example: orderExample,
              },
            },
          },
          '400': {
            description: 'Invalid request or order rule violation',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  validation: {
                    summary: 'Invalid request',
                    value: { error: 'validation_error', message: 'invalid request' },
                  },
                  inactiveProduct: {
                    summary: 'Inactive product',
                    value: { error: 'inactive_product', message: 'product is inactive' },
                  },
                  variantRequired: {
                    summary: 'Variant required',
                    value: { error: 'variant_required', message: 'variantId is required for products with variants' },
                  },
                  mixedCurrency: {
                    summary: 'Mixed currencies',
                    value: { error: 'mixed_currency', message: 'all order items must use the same currency' },
                  },
                },
              },
            },
          },
          '404': {
            description: 'Catalog product or variant not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  productNotFound: {
                    summary: 'Product not found',
                    value: { error: 'not_found', message: 'product not found' },
                  },
                  variantNotFound: {
                    summary: 'Variant not found',
                    value: { error: 'not_found', message: 'variant not found' },
                  },
                },
              },
            },
          },
          '409': {
            description: 'Duplicate order, idempotency conflict, or catalog availability conflict',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  idempotencyConflict: {
                    summary: 'Idempotency conflict',
                    value: {
                      error: 'idempotency_conflict',
                      message: 'idempotency key was already used with a different request',
                    },
                  },
                  outOfStock: {
                    summary: 'Out of stock',
                    value: {
                      error: 'out_of_stock',
                      message: 'catalog item is out of stock',
                      details: {
                        productId: '7e3d0605-7b82-4568-82f0-8c8cde8c1546',
                        requestedQuantity: 1,
                        availableStock: 0,
                      },
                    },
                  },
                  insufficientStock: {
                    summary: 'Insufficient stock',
                    value: {
                      error: 'insufficient_stock',
                      message: 'requested quantity exceeds available stock',
                      details: {
                        productId: '7e3d0605-7b82-4568-82f0-8c8cde8c1546',
                        variantId: '5d2fbe73-2f13-4057-a78e-03de4f437cb0',
                        requestedQuantity: 3,
                        availableStock: 2,
                      },
                    },
                  },
                },
              },
            },
          },
          '429': {
            description:
              'Too many checkout attempts. Public checkout is limited to 10 requests per 60 seconds per IP and optional companySlug key.',
            content: rateLimitContent,
          },
          '502': {
            description: 'Malformed or inconsistent product or price data returned by catalog-service',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  invalidCatalogData: {
                    summary: 'Invalid catalog response',
                    value: { error: 'bad_catalog_response', message: 'catalog-service returned invalid product data' },
                  },
                  invalidCatalogPrice: {
                    summary: 'Invalid catalog price',
                    value: {
                      error: 'bad_catalog_response',
                      message: 'catalog-service returned invalid product data',
                      details: { fieldErrors: { priceAmount: ['priceAmount must be an integer minor unit'] } },
                    },
                  },
                  unexpectedCatalogClientError: {
                    summary: 'Unexpected upstream lookup error',
                    value: {
                      error: 'bad_catalog_response',
                      message: 'catalog-service returned invalid product data',
                      details: { status: 409 },
                    },
                  },
                },
              },
            },
          },
          '503': {
            description: 'Catalog-service, rate limit, timeout, upstream 5xx, or order database unavailable',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  catalogUnavailable: {
                    summary: 'Catalog unavailable',
                    value: { error: 'catalog_unavailable', message: 'catalog-service is unavailable' },
                  },
                  catalogTimeout: {
                    summary: 'Catalog timeout',
                    value: { error: 'catalog_unavailable', message: 'catalog-service is unavailable' },
                  },
                  catalogRateLimited: {
                    summary: 'Catalog rate limited',
                    value: {
                      error: 'catalog_unavailable',
                      message: 'catalog-service is unavailable',
                      details: { status: 429 },
                    },
                  },
                  databaseUnavailable: {
                    summary: 'Order database unavailable',
                    value: { error: 'database_unavailable', message: 'order database is unavailable' },
                  },
                },
              },
            },
          },
          '500': {
            description: 'Internal error',
            content: errorContent,
          },
        },
      },
      get: {
        summary: 'List orders',
        description:
          'Company-scoped order list for authenticated company users. Requires a bearer token with userType=company and a valid companyId context. Supports validated offset pagination, exact-match filters, and controlled sorting only on documented fields. Query parameters are mapped server-side; arbitrary Mongo filters and sort paths are not accepted.',
        tags: ['orders'],
        security: [{ bearerAuth: [] }],
        parameters: [
          requestIdParameter,
          {
            name: 'status',
            in: 'query',
            required: false,
            schema: {
              type: 'string',
              enum: ['pending', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'],
            },
          },
          {
            name: 'paymentStatus',
            in: 'query',
            required: false,
            schema: {
              type: 'string',
              enum: ['unpaid', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded'],
            },
          },
          {
            name: 'inventoryStatus',
            in: 'query',
            required: false,
            schema: {
              type: 'string',
              enum: ['not_required', 'pending', 'reserved', 'failed', 'released'],
            },
          },
          {
            name: 'customerEmail',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'email', maxLength: 254 },
            description:
              'Trimmed and lowercased before exact match against normalized customer email, with legacy email fallback.',
          },
          {
            name: 'orderNumber',
            in: 'query',
            required: false,
            schema: { type: 'string', pattern: '^ORD-\\d{4}-\\d{6,}$', example: 'ORD-2026-000001' },
            description: 'Exact business order number. Input is normalized to uppercase.',
          },
          {
            name: 'createdFrom',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'date-time' },
            description: 'Inclusive createdAt lower bound. Must be an ISO date-time.',
          },
          {
            name: 'createdTo',
            in: 'query',
            required: false,
            schema: { type: 'string', format: 'date-time' },
            description: 'Inclusive createdAt upper bound. Must be an ISO date-time and not before createdFrom.',
          },
          {
            name: 'sortBy',
            in: 'query',
            required: false,
            schema: {
              type: 'string',
              enum: ['createdAt', 'updatedAt', 'orderNumber', 'status', 'total.amount'],
              default: 'createdAt',
            },
          },
          {
            name: 'sortDirection',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
          },
          { name: 'limit', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } },
          { name: 'offset', in: 'query', required: false, schema: { type: 'integer', minimum: 0, default: 0 } },
        ],
        responses: {
          '200': {
            description: 'Orders',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/OrderListResponse' },
                example: { items: [orderExample], total: 1, limit: 50, offset: 0 },
              },
            },
          },
          '400': {
            description: 'Invalid query parameters',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  invalidLimit: {
                    summary: 'Invalid page size',
                    value: { error: 'validation_error', message: 'invalid request' },
                  },
                  invalidSortBy: {
                    summary: 'Unsupported sort field',
                    value: { error: 'validation_error', message: 'invalid request' },
                  },
                  invalidDateRange: {
                    summary: 'createdFrom after createdTo',
                    value: { error: 'validation_error', message: 'invalid request' },
                  },
                },
              },
            },
          },
          '401': {
            description: 'Missing or invalid bearer token',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { error: 'unauthorized', message: 'missing bearer token' },
              },
            },
          },
          '403': {
            description: 'Requires a company user token and valid company context',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  forbiddenUserType: {
                    summary: 'Non-company user token',
                    value: { error: 'forbidden', message: 'requires userType: company' },
                  },
                  noCompany: {
                    summary: 'Missing company context',
                    value: { error: 'no_company', message: 'create a company first' },
                  },
                  invalidCompanyContext: {
                    summary: 'Malformed company context',
                    value: { error: 'invalid_company_context', message: 'invalid company context' },
                  },
                },
              },
            },
          },
          '429': {
            description:
              'Too many authenticated order-management requests. Protected order routes are limited to 300 requests per 5 minutes per authenticated company/user key.',
            content: rateLimitContent,
          },
          '503': {
            description: 'Order database unavailable',
            content: errorContent,
          },
          '500': {
            description: 'Internal error',
            content: errorContent,
          },
        },
      },
    },
    '/{id}': {
      get: {
        summary: 'Get order',
        description:
          'Company-scoped order detail lookup by public order id. Requires a bearer token with userType=company and a valid companyId context. Orders from other companies are not returned.',
        tags: ['orders'],
        security: [{ bearerAuth: [] }],
        parameters: [
          requestIdParameter,
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': {
            description: 'Order',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Order' },
                example: orderExample,
              },
            },
          },
          '400': {
            description: 'Invalid path parameter',
            content: errorContent,
          },
          '401': {
            description: 'Missing or invalid bearer token',
            content: errorContent,
          },
          '403': {
            description: 'Requires a company user token and valid company context',
            content: errorContent,
          },
          '404': {
            description: 'Order not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { error: 'not_found', message: 'order not found' },
              },
            },
          },
          '429': {
            description:
              'Too many authenticated order-management requests. Protected order routes are limited to 300 requests per 5 minutes per authenticated company/user key.',
            content: rateLimitContent,
          },
          '500': {
            description: 'Internal error',
            content: errorContent,
          },
          '503': {
            description: 'Order database unavailable',
            content: errorContent,
          },
        },
      },
    },
    '/{id}/status': {
      patch: {
        summary: 'Update order status',
        description:
          'Company-scoped status update for authenticated company users. Requires a bearer token with userType=company and a valid companyId context. Allowed transitions: pending->confirmed->paid->shipped->delivered and pending/confirmed/paid->cancelled. Moving an order to paid requires payment.status to already be paid. Cancelling a paid order marks refundRequired=true and refundStatus=pending; it does not call a refund provider.',
        tags: ['orders'],
        security: [{ bearerAuth: [] }],
        parameters: [
          requestIdParameter,
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/UpdateOrderStatusRequest' },
              examples: {
                confirm: {
                  summary: 'Confirm order',
                  value: { status: 'confirmed', reason: 'seller accepted order' },
                },
                cancel: {
                  summary: 'Cancel order',
                  value: {
                    status: 'cancelled',
                    reason: 'buyer requested cancellation',
                    cancellationType: 'customer_request',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Updated order',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Order' },
                examples: {
                  confirmed: {
                    summary: 'Order confirmed',
                    value: {
                      ...orderExample,
                      status: 'confirmed',
                      timeline: [
                        ...orderExample.timeline,
                        {
                          type: 'status_changed',
                          message: 'Order status changed from pending to confirmed',
                          createdAt: '2026-05-26T10:05:00.000Z',
                          actorType: 'company',
                          actorId: 'seller-user-id',
                          metadata: { from: 'pending', to: 'confirmed' },
                        },
                      ],
                    },
                  },
                  paidCancellation: {
                    summary: 'Paid order cancelled; refund pending',
                    value: {
                      ...orderExample,
                      status: 'cancelled',
                      payment: { status: 'paid', paidAt: '2026-05-26T10:05:00.000Z' },
                      cancelledAt: '2026-05-26T10:15:00.000Z',
                      cancelledBy: 'seller-user-id',
                      cancellationReason: 'buyer requested cancellation',
                      cancellationType: 'customer_request',
                      refundRequired: true,
                      refundStatus: 'pending',
                      timeline: [
                        ...orderExample.timeline,
                        {
                          type: 'status_changed',
                          message: 'Order status changed from paid to cancelled',
                          createdAt: '2026-05-26T10:15:00.000Z',
                          actorType: 'company',
                          actorId: 'seller-user-id',
                          metadata: { from: 'paid', to: 'cancelled' },
                        },
                        {
                          type: 'cancelled',
                          message: 'Order cancelled',
                          createdAt: '2026-05-26T10:15:00.000Z',
                          actorType: 'company',
                          actorId: 'seller-user-id',
                          metadata: { cancellationType: 'customer_request', refundRequired: true },
                        },
                        {
                          type: 'refund_required',
                          message: 'Refund required',
                          createdAt: '2026-05-26T10:15:00.000Z',
                          actorType: 'company',
                          actorId: 'seller-user-id',
                          metadata: { refundRequired: true, refundStatus: 'pending' },
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
          '400': {
            description: 'Invalid path parameter, status, or status transition',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                examples: {
                  invalidStatusTransition: {
                    summary: 'Cannot cancel shipped order',
                    value: {
                      error: 'invalid_status_transition',
                      message: 'cannot transition order from shipped to cancelled',
                      details: { from: 'shipped', to: 'cancelled', allowed: ['delivered'] },
                    },
                  },
                  deliveredCancellation: {
                    summary: 'Cannot cancel delivered order',
                    value: {
                      error: 'invalid_status_transition',
                      message: 'cannot transition order from delivered to cancelled',
                      details: { from: 'delivered', to: 'cancelled', allowed: [] },
                    },
                  },
                  duplicateCancellation: {
                    summary: 'Cannot cancel already cancelled order',
                    value: {
                      error: 'invalid_status_transition',
                      message: 'cannot transition order from cancelled to cancelled',
                      details: { from: 'cancelled', to: 'cancelled', allowed: [] },
                    },
                  },
                  paymentRequired: {
                    summary: 'Payment state does not allow paid order status',
                    value: {
                      error: 'payment_required',
                      message: 'order cannot be marked paid until payment is paid',
                      details: { orderStatus: 'confirmed', paymentStatus: 'unpaid' },
                    },
                  },
                },
              },
            },
          },
          '401': {
            description: 'Missing or invalid bearer token',
            content: errorContent,
          },
          '403': {
            description: 'Requires a company user token, valid company context, and valid auth actor context',
            content: errorContent,
          },
          '404': {
            description: 'Order not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { error: 'not_found', message: 'order not found' },
              },
            },
          },
          '409': {
            description: 'Concurrent status update conflict',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
                example: { error: 'status_conflict', message: 'order status changed before update could be applied' },
              },
            },
          },
          '429': {
            description:
              'Too many authenticated order-management requests. Protected order routes are limited to 300 requests per 5 minutes per authenticated company/user key.',
            content: rateLimitContent,
          },
          '503': {
            description: 'Order database unavailable',
            content: errorContent,
          },
          '500': {
            description: 'Internal error',
            content: errorContent,
          },
        },
      },
    },
  },
};

export function mountSwagger(app: Application, basePath = '/docs') {
  app.get(`${basePath}.json`, (_req, res) => res.json(spec));
  app.use(basePath, swaggerUi.serveFiles(spec, {}), swaggerUi.setup(spec));
}
