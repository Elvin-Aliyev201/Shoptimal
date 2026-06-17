import { z } from 'zod';
import {
  CANCELLATION_TYPES,
  INVENTORY_STATUSES,
  ORDER_TIMELINE_ACTOR_TYPES,
  ORDER_TIMELINE_EVENT_TYPES,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  REFUND_STATUSES,
} from '../models/order.model.js';

const nonEmptyString = z.string().trim().min(1);
const uuidString = nonEmptyString.uuid();
const phoneSchema = nonEmptyString
  .max(40)
  .regex(/^\+?[0-9][0-9 ()\-./]{5,39}$/, 'phone must be a valid contact number');
const variantOptionValueSchema = z.union([z.string(), z.number(), z.boolean()]);
const variantOptionsSchema = z.record(z.string(), variantOptionValueSchema);
const timelineMetadataValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const timelineMetadataSchema = z.record(z.string(), timelineMetadataValueSchema);
const orderNumberQuerySchema = nonEmptyString
  .max(32)
  .transform((value) => value.toUpperCase())
  .refine((value) => /^ORD-\d{4}-\d{6,}$/.test(value), {
    message: 'orderNumber must match ORD-YYYY-NNNNNN',
  });
const isoDateTimeStringSchema = z.string().trim().datetime({ offset: true });

export const LIST_ORDER_SORT_FIELDS = ['createdAt', 'updatedAt', 'orderNumber', 'status', 'total.amount'] as const;
export const LIST_ORDER_SORT_DIRECTIONS = ['asc', 'desc'] as const;

export const authSubjectSchema = uuidString;
export const companyIdSchema = uuidString;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export const inventoryStatusSchema = z.enum(INVENTORY_STATUSES);
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export const cancellationTypeSchema = z.enum(CANCELLATION_TYPES);
export const refundStatusSchema = z.enum(REFUND_STATUSES);
export const timelineEventTypeSchema = z.enum(ORDER_TIMELINE_EVENT_TYPES);
export const timelineActorTypeSchema = z.enum(ORDER_TIMELINE_ACTOR_TYPES);

export const moneySchema = z.object({
  amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  currency: z.string().regex(/^[A-Z]{3}$/, 'currency must be an uppercase 3-letter code'),
});

export const customerSchema = z
  .object({
    userId: uuidString.optional(),
    name: nonEmptyString.max(160).optional(),
    email: z.string().trim().email().toLowerCase().optional(),
    phone: phoneSchema.optional(),
  })
  .strict()
  .refine((customer) => customer.email !== undefined || customer.phone !== undefined, {
    message: 'customer must include email or phone',
  });

export const orderItemSchema = z.object({
  productId: uuidString,
  variantId: uuidString.optional(),
  sku: nonEmptyString.max(80),
  name: nonEmptyString.max(240),
  slug: nonEmptyString.max(120).optional(),
  quantity: z.number().int().positive(),
  unitPrice: moneySchema,
  lineTotal: moneySchema,
  imageUrl: z.string().url().optional(),
  variantOptions: variantOptionsSchema.optional(),
  stockTrackingEnabled: z.boolean().optional(),
  snapshotAt: z.coerce.date().optional(),
  catalogUpdatedAt: z.coerce.date().optional(),
});

export const paymentSchema = z.object({
  status: paymentStatusSchema,
  method: nonEmptyString.max(80).optional(),
  provider: nonEmptyString.max(80).optional(),
  providerPaymentId: nonEmptyString.max(160).optional(),
  paidAt: z.coerce.date().optional(),
  failedAt: z.coerce.date().optional(),
  refundedAt: z.coerce.date().optional(),
});

export const timelineEventSchema = z.object({
  type: timelineEventTypeSchema,
  message: nonEmptyString.max(500),
  createdAt: z.coerce.date(),
  actorType: timelineActorTypeSchema.optional(),
  actorId: nonEmptyString.max(160).optional(),
  metadata: timelineMetadataSchema.optional(),
});

export const createOrderItemSchema = z
  .object({
    productRef: nonEmptyString,
    variantId: uuidString.optional(),
    quantity: z.number().int().positive(),
  })
  .strict();

export const createOrderSchema = z
  .object({
    companySlug: nonEmptyString,
    companyId: uuidString.optional(),
    customer: customerSchema,
    items: z.array(createOrderItemSchema).min(1, 'order must contain at least one item'),
    source: nonEmptyString.max(80).optional(),
    shippingAddress: nonEmptyString.max(1000).optional(),
  })
  .strict();

export const updateOrderStatusSchema = z
  .object({
    status: orderStatusSchema,
    reason: nonEmptyString.max(500).optional(),
    cancellationType: cancellationTypeSchema.optional(),
  })
  .strict();

export const orderParamsSchema = z.object({
  id: uuidString,
});

export const listOrdersQuerySchema = z
  .object({
    status: orderStatusSchema.optional(),
    paymentStatus: paymentStatusSchema.optional(),
    inventoryStatus: inventoryStatusSchema.optional(),
    customerEmail: z.string().trim().email().max(254).toLowerCase().optional(),
    orderNumber: orderNumberQuerySchema.optional(),
    createdFrom: isoDateTimeStringSchema.optional(),
    createdTo: isoDateTimeStringSchema.optional(),
    sortBy: z.enum(LIST_ORDER_SORT_FIELDS).default('createdAt'),
    sortDirection: z.enum(LIST_ORDER_SORT_DIRECTIONS).default('desc'),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict()
  .refine(
    (query) =>
      !query.createdFrom || !query.createdTo || Date.parse(query.createdFrom) <= Date.parse(query.createdTo),
    {
      message: 'createdFrom must be before or equal to createdTo',
      path: ['createdTo'],
    },
  );

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type OrderParams = z.infer<typeof orderParamsSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
