import { randomUUID } from 'node:crypto';
import mongoose, { type HydratedDocument, type Model } from 'mongoose';

const { Schema } = mongoose;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._~:-]+$/;
const ORDER_NUMBER_PATTERN = /^ORD-\d{4}-\d{6,}$/;

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'paid',
  'shipped',
  'delivered',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const INVENTORY_STATUSES = ['not_required', 'pending', 'reserved', 'failed', 'released'] as const;

export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];

export const PAYMENT_STATUSES = ['unpaid', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded'] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const CANCELLATION_TYPES = ['customer_request', 'company_action', 'system'] as const;

export type CancellationType = (typeof CANCELLATION_TYPES)[number];

export const REFUND_STATUSES = ['not_required', 'pending', 'refunded', 'failed'] as const;

export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const ORDER_TIMELINE_EVENT_TYPES = [
  'order_created',
  'status_changed',
  'payment_status_changed',
  'cancelled',
  'refund_required',
  'inventory_status_changed',
] as const;

export type OrderTimelineEventType = (typeof ORDER_TIMELINE_EVENT_TYPES)[number];

export const ORDER_TIMELINE_ACTOR_TYPES = ['customer', 'company', 'system'] as const;

export type OrderTimelineActorType = (typeof ORDER_TIMELINE_ACTOR_TYPES)[number];

export interface Money {
  amount: number;
  currency: string;
}

export type VariantOptionValue = string | number | boolean;
export type VariantOptions = Record<string, VariantOptionValue>;

export interface OrderCustomer {
  userId?: string;
  name?: string;
  email?: string;
  normalizedEmail?: string;
  phone?: string;
  normalizedPhone?: string;
}

export interface OrderItem {
  productId: string;
  variantId?: string;
  sku: string;
  name: string;
  slug?: string;
  quantity: number;
  unitPrice: Money;
  lineTotal: Money;
  imageUrl?: string;
  variantOptions?: VariantOptions;
  stockTrackingEnabled?: boolean;
  snapshotAt?: Date;
  catalogUpdatedAt?: Date;
}

export interface OrderStatusHistoryEntry {
  from: OrderStatus;
  to: OrderStatus;
  changedAt: Date;
  reason?: string;
  changedBy?: string;
}

export interface OrderPayment {
  status: PaymentStatus;
  method?: string;
  provider?: string;
  providerPaymentId?: string;
  paidAt?: Date;
  failedAt?: Date;
  refundedAt?: Date;
}

export type OrderTimelineMetadataValue = string | number | boolean | null;
export type OrderTimelineMetadata = Record<string, OrderTimelineMetadataValue>;

export interface OrderTimelineEvent {
  type: OrderTimelineEventType;
  message: string;
  createdAt: Date;
  actorType?: OrderTimelineActorType;
  actorId?: string;
  metadata?: OrderTimelineMetadata;
}

export interface Order {
  orderId: string;
  orderNumber?: string;
  companyId: string;
  status: OrderStatus;
  customer?: OrderCustomer;
  items: OrderItem[];
  total: Money;
  inventoryStatus: InventoryStatus;
  inventoryReservationId?: string;
  inventoryCheckedAt?: Date;
  inventoryFailureReason?: string;
  payment: OrderPayment;
  cancelledAt?: Date;
  cancelledBy?: string;
  cancellationReason?: string;
  cancellationType?: CancellationType;
  refundRequired: boolean;
  refundStatus: RefundStatus;
  timeline: OrderTimelineEvent[];
  statusHistory?: OrderStatusHistoryEntry[];
  idempotencyKey?: string;
  requestHash?: string;
  source?: string;
  shippingAddress?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type OrderDocument = HydratedDocument<Order>;
export type OrderModel = Model<Order>;

export interface OrderNumberCounter {
  key: string;
  sequence: number;
  createdAt: Date;
  updatedAt: Date;
}

export type OrderNumberCounterModel = Model<OrderNumberCounter>;

const moneySchema = new Schema<Money>(
  {
    amount: { type: Number, required: true, min: 0, max: Number.MAX_SAFE_INTEGER, immutable: true },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      minlength: 3,
      maxlength: 3,
      match: CURRENCY_PATTERN,
      immutable: true,
    },
  },
  { _id: false },
);

const customerSchema = new Schema<OrderCustomer>(
  {
    userId: { type: String, trim: true },
    name: { type: String, trim: true, maxlength: 160 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    normalizedEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 40 },
    normalizedPhone: { type: String, trim: true, maxlength: 40 },
  },
  { _id: false },
);

const orderItemSchema = new Schema<OrderItem>(
  {
    productId: { type: String, required: true, trim: true, match: UUID_PATTERN, immutable: true },
    variantId: { type: String, trim: true, match: UUID_PATTERN, immutable: true },
    sku: { type: String, required: true, trim: true, maxlength: 80, immutable: true },
    name: { type: String, required: true, trim: true, maxlength: 240, immutable: true },
    slug: { type: String, trim: true, maxlength: 120, immutable: true },
    quantity: { type: Number, required: true, min: 1, immutable: true },
    unitPrice: { type: moneySchema, required: true, immutable: true },
    lineTotal: { type: moneySchema, required: true, immutable: true },
    imageUrl: { type: String, trim: true, maxlength: 2048, immutable: true },
    variantOptions: {
      type: Schema.Types.Mixed,
      immutable: true,
      validate: {
        validator: isVariantOptions,
        message: 'variantOptions must be a flat object of primitive values',
      },
    },
    stockTrackingEnabled: { type: Boolean, immutable: true },
    snapshotAt: { type: Date, required: true, immutable: true },
    catalogUpdatedAt: { type: Date, immutable: true },
  },
  { _id: false },
);

const statusHistorySchema = new Schema<OrderStatusHistoryEntry>(
  {
    from: { type: String, required: true, enum: ORDER_STATUSES },
    to: { type: String, required: true, enum: ORDER_STATUSES },
    changedAt: { type: Date, required: true },
    reason: { type: String, trim: true, maxlength: 500 },
    changedBy: { type: String, trim: true, maxlength: 160 },
  },
  { _id: false },
);

const paymentSchema = new Schema<OrderPayment>(
  {
    status: { type: String, required: true, enum: PAYMENT_STATUSES, default: 'unpaid' },
    method: { type: String, trim: true, maxlength: 80 },
    provider: { type: String, trim: true, maxlength: 80 },
    providerPaymentId: { type: String, trim: true, maxlength: 160 },
    paidAt: { type: Date },
    failedAt: { type: Date },
    refundedAt: { type: Date },
  },
  { _id: false },
);

const timelineEventSchema = new Schema<OrderTimelineEvent>(
  {
    type: { type: String, required: true, enum: ORDER_TIMELINE_EVENT_TYPES },
    message: { type: String, required: true, trim: true, maxlength: 500 },
    createdAt: { type: Date, required: true },
    actorType: { type: String, enum: ORDER_TIMELINE_ACTOR_TYPES },
    actorId: { type: String, trim: true, maxlength: 160 },
    metadata: {
      type: Schema.Types.Mixed,
      validate: {
        validator: isTimelineMetadata,
        message: 'metadata must be a flat object of primitive values',
      },
    },
  },
  { _id: false },
);

const orderSchema = new Schema<Order>(
  {
    orderId: { type: String, required: true, default: randomUUID, match: UUID_PATTERN, immutable: true },
    orderNumber: { type: String, trim: true, match: ORDER_NUMBER_PATTERN, immutable: true },
    companyId: { type: String, required: true, trim: true, match: UUID_PATTERN, immutable: true },
    status: { type: String, required: true, enum: ORDER_STATUSES, default: 'pending' },
    customer: { type: customerSchema },
    items: {
      type: [orderItemSchema],
      required: true,
      immutable: true,
      validate: {
        validator: (items: OrderItem[]) => items.length > 0,
        message: 'order must contain at least one item',
      },
    },
    total: { type: moneySchema, required: true, immutable: true },
    inventoryStatus: { type: String, required: true, enum: INVENTORY_STATUSES, default: 'not_required' },
    inventoryReservationId: { type: String, trim: true, maxlength: 160 },
    inventoryCheckedAt: { type: Date },
    inventoryFailureReason: { type: String, trim: true, maxlength: 500 },
    payment: { type: paymentSchema, required: true, default: () => ({ status: 'unpaid' }) },
    cancelledAt: { type: Date },
    cancelledBy: { type: String, trim: true, maxlength: 160 },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    cancellationType: { type: String, enum: CANCELLATION_TYPES },
    refundRequired: { type: Boolean, required: true, default: false },
    refundStatus: { type: String, required: true, enum: REFUND_STATUSES, default: 'not_required' },
    timeline: { type: [timelineEventSchema], default: [] },
    statusHistory: { type: [statusHistorySchema], default: [] },
    idempotencyKey: { type: String, trim: true, maxlength: 128, match: IDEMPOTENCY_KEY_PATTERN, immutable: true },
    requestHash: { type: String, trim: true, match: SHA256_PATTERN, immutable: true },
    source: { type: String, trim: true, maxlength: 80 },
    shippingAddress: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true },
);

orderSchema.index({ orderId: 1 }, { unique: true });
orderSchema.index(
  { orderNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { orderNumber: { $type: 'string' } },
  },
);
orderSchema.index({ companyId: 1, createdAt: -1 });
orderSchema.index({ companyId: 1, status: 1, createdAt: -1 });
orderSchema.index({ companyId: 1, 'payment.status': 1, createdAt: -1 });
orderSchema.index({ companyId: 1, inventoryStatus: 1, createdAt: -1 });
orderSchema.index(
  { companyId: 1, 'customer.normalizedEmail': 1, createdAt: -1 },
  { partialFilterExpression: { 'customer.normalizedEmail': { $type: 'string' } } },
);
orderSchema.index(
  { companyId: 1, 'customer.email': 1, createdAt: -1 },
  { partialFilterExpression: { 'customer.email': { $type: 'string' } } },
);
orderSchema.index(
  { companyId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);

export const OrderModel: OrderModel =
  (mongoose.models.Order as OrderModel | undefined) ?? mongoose.model<Order, OrderModel>('Order', orderSchema);

const orderNumberCounterSchema = new Schema<OrderNumberCounter>(
  {
    key: { type: String, required: true, trim: true },
    sequence: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

orderNumberCounterSchema.index({ key: 1 }, { unique: true });

export const OrderNumberCounterModel: OrderNumberCounterModel =
  (mongoose.models.OrderNumberCounter as OrderNumberCounterModel | undefined) ??
  mongoose.model<OrderNumberCounter, OrderNumberCounterModel>('OrderNumberCounter', orderNumberCounterSchema);

function isVariantOptions(value: unknown): value is VariantOptions {
  if (value === undefined) {
    return true;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value as Record<string, unknown>).every(isVariantOptionValue);
}

function isVariantOptionValue(value: unknown): value is VariantOptionValue {
  return typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
}

function isTimelineMetadata(value: unknown): value is OrderTimelineMetadata {
  if (value === undefined) {
    return true;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.values(value as Record<string, unknown>).every(isTimelineMetadataValue);
}

function isTimelineMetadataValue(value: unknown): value is OrderTimelineMetadataValue {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}
