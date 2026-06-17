import mongoose, { type FilterQuery, type SortOrder } from 'mongoose';
import { ConflictError, DomainError, NotFoundError } from '@shoptimal/shared-errors';
import { createLogger } from '@shoptimal/shared-logger';
import { getProductForOrder, type CatalogProductSnapshot } from '../clients/catalog.client.js';
import { normalizeCustomerSnapshot } from './customer-snapshot.js';
import { determineInventoryReservationRequirement } from './inventory-reservation.js';
import { buildCancellationMetadata } from './order-cancellation.workflow.js';
import { createOrderRequestHash } from './order-idempotency.js';
import { generateOrderNumber } from './order-number.generator.js';
import { assertOrderStatusTransition } from './order-status.workflow.js';
import {
  cancelledEvent,
  inventoryStatusChangedEvent,
  orderCreatedEvent,
  refundRequiredEvent,
  statusChangedEvent,
} from './order-timeline.js';
import {
  OrderModel,
  type CancellationType,
  type InventoryStatus,
  type Money,
  type Order,
  type OrderCustomer,
  type OrderDocument,
  type OrderItem,
  type PaymentStatus,
  type OrderStatus,
  type OrderStatusHistoryEntry,
} from '../models/order.model.js';

const log = createLogger('order-service:orders');

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const ORDER_NUMBER_CREATE_RETRY_LIMIT = 3;
const LIST_ORDER_SORT_PATHS = {
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  orderNumber: 'orderNumber',
  status: 'status',
  'total.amount': 'total.amount',
} as const;

type ListOrdersSortBy = keyof typeof LIST_ORDER_SORT_PATHS;
type ListOrdersSortDirection = 'asc' | 'desc';

export interface CreateOrderItemInput {
  productRef: string;
  variantId?: string;
  quantity: number;
}

export interface CreateOrderInput {
  companySlug: string;
  companyId?: string;
  customer: OrderCustomer;
  items: CreateOrderItemInput[];
  idempotencyKey?: string;
  requestId?: string;
  source?: string;
  shippingAddress?: string;
}

export interface ListOrdersInput {
  companyId: string;
  requestId?: string;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  inventoryStatus?: InventoryStatus;
  customerEmail?: string;
  orderNumber?: string;
  createdFrom?: string;
  createdTo?: string;
  sortBy?: ListOrdersSortBy;
  sortDirection?: ListOrdersSortDirection;
  limit?: number;
  offset?: number;
}

export interface GetOrderByIdInput {
  companyId: string;
  orderId: string;
  requestId?: string;
}

export interface UpdateOrderStatusInput extends GetOrderByIdInput {
  status: OrderStatus;
  reason?: string;
  cancellationType?: CancellationType;
  changedBy?: string;
}

export interface ListOrdersResult {
  items: Order[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateOrderResult {
  order: Order;
  replayed: boolean;
}

interface CreateOrderDocumentInput {
  companyId: string;
  status: 'pending';
  customer: OrderCustomer;
  items: OrderItem[];
  total: Money;
  inventoryStatus: InventoryStatus;
  inventoryCheckedAt?: Date;
  payment: { status: 'unpaid' };
  idempotencyKey?: string;
  requestHash?: string;
  source?: string;
  shippingAddress?: string;
}

interface CreateOrderDocumentWithRetryInput {
  createInput: CreateOrderDocumentInput;
  companyId: string;
  itemCount: number;
  snapshotAt: Date;
  inventoryStatus: InventoryStatus;
  inventoryCheckedAt?: Date;
  idempotencyKey?: string;
  requestHash?: string;
  requestId?: string;
}

export async function createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
  const companySlug = requiredString(input.companySlug, 'companySlug');
  const expectedCompanyId = optionalString(input.companyId, 'companyId');
  const idempotencyKey = optionalString(input.idempotencyKey, 'idempotencyKey');
  const source = optionalString(input.source, 'source');
  const shippingAddress = optionalString(input.shippingAddress, 'shippingAddress');
  const customer = normalizeCustomerSnapshot(input.customer);

  if (input.items.length === 0) {
    throw new DomainError('empty_order', 'order must contain at least one item', 400);
  }

  const normalizedItems = input.items.map((item) => ({
    quantity: positiveInteger(item.quantity, 'quantity'),
    productRef: requiredString(item.productRef, 'productRef'),
    variantId: optionalString(item.variantId, 'variantId'),
  }));

  const requestHash = idempotencyKey
    ? createOrderRequestHash({
        companySlug,
        ...(expectedCompanyId ? { companyId: expectedCompanyId } : {}),
        customer,
        items: normalizedItems,
        ...(source ? { source } : {}),
        ...(shippingAddress ? { shippingAddress } : {}),
      })
    : undefined;

  // Pre-checks reduce duplicate catalog work; the unique index and duplicate-key recovery enforce idempotency.
  if (idempotencyKey && requestHash && expectedCompanyId) {
    const existing = await findIdempotentOrder(expectedCompanyId, idempotencyKey);
    if (existing) {
      return resolveIdempotentReplay(existing, requestHash, input.requestId);
    }
  }

  const resolvedItems = await Promise.all(
    normalizedItems.map(async (item) => {
      const product = await getProductForOrder({
        companySlug,
        productRef: item.productRef,
        ...(item.variantId ? { variantId: item.variantId } : {}),
        ...(input.requestId ? { requestId: input.requestId } : {}),
      });
      return { product, quantity: item.quantity };
    }),
  );

  const firstItem = resolvedItems[0];
  if (!firstItem) {
    throw new DomainError('empty_order', 'order must contain at least one item', 400);
  }

  const companyId = firstItem.product.companyId;
  if (expectedCompanyId && expectedCompanyId !== companyId) {
    throw new DomainError('company_mismatch', 'catalog product does not belong to the requested company', 400);
  }

  if (idempotencyKey && requestHash) {
    const existing = await findIdempotentOrder(companyId, idempotencyKey);
    if (existing) {
      return resolveIdempotentReplay(existing, requestHash, input.requestId);
    }
  }

  const currency = firstItem.product.unitPrice.currency;
  const snapshotAt = new Date();
  const orderItems: OrderItem[] = [];
  const requestedStockQuantities = new Map<string, number>();
  let totalAmount = 0;

  for (const resolved of resolvedItems) {
    if (resolved.product.companyId !== companyId) {
      throw new DomainError('mixed_company', 'all order items must belong to the same company', 400);
    }
    if (resolved.product.unitPrice.currency !== currency) {
      throw new DomainError('mixed_currency', 'all order items must use the same currency', 400);
    }
    const requestedQuantity = addRequestedStockQuantity(
      requestedStockQuantities,
      resolved.product,
      resolved.quantity,
    );
    assertCatalogStockAllowsQuantity(resolved.product, requestedQuantity);

    const lineTotal = multiplyMoney(resolved.product.unitPrice, resolved.quantity);
    totalAmount = addAmounts(totalAmount, lineTotal.amount);

    // Order item snapshots preserve commercial checkout state only; catalog attributes,
    // categories, SEO, and marketing copy remain catalog concerns.
    orderItems.push({
      productId: resolved.product.productId,
      ...(resolved.product.variantId ? { variantId: resolved.product.variantId } : {}),
      sku: resolved.product.sku,
      name: resolved.product.name,
      ...(resolved.product.slug ? { slug: resolved.product.slug } : {}),
      quantity: resolved.quantity,
      unitPrice: resolved.product.unitPrice,
      lineTotal,
      ...(resolved.product.imageUrl ? { imageUrl: resolved.product.imageUrl } : {}),
      ...(resolved.product.variantOptions ? { variantOptions: resolved.product.variantOptions } : {}),
      snapshotAt,
      ...(resolved.product.catalogUpdatedAt ? { catalogUpdatedAt: resolved.product.catalogUpdatedAt } : {}),
    });
  }

  const total: Money = { amount: totalAmount, currency };
  const inventoryDecision = determineInventoryReservationRequirement(
    resolvedItems.map((resolved) => ({
      ...(resolved.product.stock !== undefined ? { stock: resolved.product.stock } : {}),
    })),
    snapshotAt,
  );
  const createInput: CreateOrderDocumentInput = {
    companyId,
    status: 'pending' as const,
    customer,
    items: orderItems,
    total,
    inventoryStatus: inventoryDecision.inventoryStatus,
    ...(inventoryDecision.inventoryCheckedAt ? { inventoryCheckedAt: inventoryDecision.inventoryCheckedAt } : {}),
    payment: { status: 'unpaid' as const },
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(requestHash ? { requestHash } : {}),
    ...(source ? { source } : {}),
    ...(shippingAddress ? { shippingAddress } : {}),
  };

  return createOrderDocumentWithRetry({
    createInput,
    companyId,
    itemCount: orderItems.length,
    snapshotAt,
    inventoryStatus: inventoryDecision.inventoryStatus,
    ...(inventoryDecision.inventoryCheckedAt ? { inventoryCheckedAt: inventoryDecision.inventoryCheckedAt } : {}),
    ...(idempotencyKey ? { idempotencyKey } : {}),
    ...(requestHash ? { requestHash } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
  });
}

export async function listOrders(input: ListOrdersInput): Promise<ListOrdersResult> {
  const companyId = requiredString(input.companyId, 'companyId');
  const limit = normalizeLimit(input.limit);
  const offset = normalizeOffset(input.offset);
  const filter = buildListOrdersFilter(input, companyId);
  const sort = buildListOrdersSort(input);

  const [documents, total] = await withMongoErrorMapping(() =>
    Promise.all([
      OrderModel.find(filter).sort(sort).skip(offset).limit(limit).lean().exec(),
      OrderModel.countDocuments(filter).exec(),
    ]),
  );

  return {
    items: documents.map(toOrder),
    total,
    limit,
    offset,
  };
}

export async function getOrderById(input: GetOrderByIdInput): Promise<Order> {
  const companyId = requiredString(input.companyId, 'companyId');
  const orderId = requiredString(input.orderId, 'orderId');
  const document = await withMongoErrorMapping(() => OrderModel.findOne({ companyId, orderId }).lean().exec());

  if (!document) {
    throw new NotFoundError('order');
  }

  return toOrder(document);
}

export async function updateOrderStatus(input: UpdateOrderStatusInput): Promise<Order> {
  const companyId = requiredString(input.companyId, 'companyId');
  const orderId = requiredString(input.orderId, 'orderId');
  const reason = optionalString(input.reason, 'reason');
  const changedBy = optionalString(input.changedBy, 'changedBy');
  const cancellationType = input.cancellationType;
  const existing = await withMongoErrorMapping(() => OrderModel.findOne({ companyId, orderId }).exec());

  if (!existing) {
    throw new NotFoundError('order');
  }

  assertOrderStatusTransition(existing.status, input.status);
  assertPaymentAllowsOrderStatus(existing, input.status);
  const changedAt = new Date();
  const setFields: Partial<Order> = { status: input.status };
  const actor = timelineActor(changedBy);
  const timelineEvents = [
    statusChangedEvent({
      from: existing.status,
      to: input.status,
      createdAt: changedAt,
      ...actor,
    }),
  ];

  if (input.status === 'cancelled') {
    const cancellationMetadata = buildCancellationMetadata({
      orderStatus: existing.status,
      paymentStatus: existing.payment?.status ?? 'unpaid',
      ...(reason ? { reason } : {}),
      ...(changedBy ? { cancelledBy: changedBy } : {}),
      ...(cancellationType ? { cancellationType } : {}),
      cancelledAt: changedAt,
    });

    Object.assign(
      setFields,
      cancellationMetadata,
    );
    timelineEvents.push(
      cancelledEvent({
        cancellationType: cancellationMetadata.cancellationType,
        refundRequired: cancellationMetadata.refundRequired,
        createdAt: changedAt,
        ...actor,
      }),
    );

    if (cancellationMetadata.refundRequired) {
      timelineEvents.push(
        refundRequiredEvent({
          refundStatus: cancellationMetadata.refundStatus,
          createdAt: changedAt,
          ...actor,
        }),
      );
    }
  }

  const historyEntry: OrderStatusHistoryEntry = {
    from: existing.status,
    to: input.status,
    changedAt,
    ...(reason ? { reason } : {}),
    ...(changedBy ? { changedBy } : {}),
  };

  // Status, cancellation/refund readiness, status history, and timeline append stay in one atomic order update.
  const document = await withMongoErrorMapping(() =>
    OrderModel.findOneAndUpdate(
      { companyId, orderId, status: existing.status },
      { $set: setFields, $push: { statusHistory: historyEntry, timeline: { $each: timelineEvents } } },
      { new: true, runValidators: true },
    ).exec(),
  );

  if (!document) {
    throw new DomainError('status_conflict', 'order status changed before update could be applied', 409);
  }

  log.info(
    {
      requestId: input.requestId,
      orderId,
      orderNumber: document.orderNumber,
      companyId,
      from: existing.status,
      to: input.status,
    },
    'order status updated',
  );
  if (input.status === 'cancelled') {
    log.info(
      {
        requestId: input.requestId,
        orderId,
        orderNumber: document.orderNumber,
        companyId,
        cancellationType: document.cancellationType,
        refundRequired: document.refundRequired,
        refundStatus: document.refundStatus,
      },
      'order cancelled',
    );
  }
  return toOrder(document);
}

async function createOrderDocumentWithRetry(input: CreateOrderDocumentWithRetryInput): Promise<CreateOrderResult> {
  for (let attempt = 1; attempt <= ORDER_NUMBER_CREATE_RETRY_LIMIT; attempt += 1) {
    // Counter allocation is intentionally outside the order insert; numbers are unique and monotonic, not gapless.
    const orderNumber = await withMongoErrorMapping(() => generateOrderNumber());

    try {
      const created = await OrderModel.create({
        ...input.createInput,
        orderNumber,
        timeline: [
          orderCreatedEvent({ createdAt: input.snapshotAt, actorType: 'customer', orderNumber }),
          inventoryStatusChangedEvent({
            to: input.inventoryStatus,
            createdAt: input.inventoryCheckedAt ?? input.snapshotAt,
            actorType: 'system',
          }),
        ],
      });

      log.info(
        {
          requestId: input.requestId,
          orderId: created.orderId,
          orderNumber,
          companyId: input.companyId,
          itemCount: input.itemCount,
          inventoryStatus: input.inventoryStatus,
          replayed: false,
        },
        'order created',
      );
      return { order: toOrder(created), replayed: false };
    } catch (err) {
      if (
        input.idempotencyKey &&
        input.requestHash &&
        isIdempotencyDuplicateError(err, input.companyId, input.idempotencyKey)
      ) {
        const existing = await findIdempotentOrder(input.companyId, input.idempotencyKey);
        if (existing) {
          return resolveIdempotentReplay(existing, input.requestHash, input.requestId);
        }
      }

      if (isOrderNumberDuplicateError(err, orderNumber)) {
        if (attempt < ORDER_NUMBER_CREATE_RETRY_LIMIT) {
          continue;
        }
        throw new DomainError('order_number_conflict', 'could not allocate a unique order number', 409);
      }

      throw mapMongoError(err);
    }
  }

  throw new DomainError('order_number_conflict', 'could not allocate a unique order number', 409);
}

async function findIdempotentOrder(companyId: string, idempotencyKey: string): Promise<SerializableOrder | null> {
  return withMongoErrorMapping(() => OrderModel.findOne({ companyId, idempotencyKey }).lean().exec());
}

function resolveIdempotentReplay(
  document: SerializableOrder,
  requestHash: string,
  requestId: string | undefined,
): CreateOrderResult {
  if (document.requestHash === requestHash) {
    log.info(
      {
        requestId,
        companyId: document.companyId,
        orderId: document.orderId,
        orderNumber: document.orderNumber,
        replayed: true,
      },
      'idempotent order replayed',
    );
    return { order: toOrder(document), replayed: true };
  }

  log.warn(
    {
      requestId,
      companyId: document.companyId,
      orderId: document.orderId,
      orderNumber: document.orderNumber,
    },
    'idempotency conflict',
  );
  throw new DomainError(
    'idempotency_conflict',
    'idempotency key was already used with a different request',
    409,
  );
}

function requiredString(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new DomainError('bad_request', `${field} is required`, 400);
  }
  return trimmed;
}

function optionalString(value: string | undefined, field: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return requiredString(value, field);
}

function positiveInteger(value: number, field: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new DomainError('bad_request', `${field} must be a positive integer`, 400);
  }
  return value;
}

function assertCatalogStockAllowsQuantity(product: CatalogProductSnapshot, quantity: number): void {
  if (product.stock === undefined) {
    return;
  }

  const details = {
    productId: product.productId,
    ...(product.variantId ? { variantId: product.variantId } : {}),
    requestedQuantity: quantity,
    availableStock: product.stock,
  };

  if (product.stock <= 0) {
    throw new DomainError('out_of_stock', 'catalog item is out of stock', 409, details);
  }
  if (quantity > product.stock) {
    throw new DomainError('insufficient_stock', 'requested quantity exceeds available stock', 409, details);
  }
}

function addRequestedStockQuantity(
  quantities: Map<string, number>,
  product: CatalogProductSnapshot,
  quantity: number,
): number {
  const key = catalogAvailabilityKey(product);
  const total = (quantities.get(key) ?? 0) + quantity;
  if (!Number.isSafeInteger(total)) {
    throw new DomainError('amount_overflow', 'requested quantity is too large', 400);
  }
  quantities.set(key, total);
  return total;
}

function catalogAvailabilityKey(product: CatalogProductSnapshot): string {
  return `${product.productId}:${product.variantId ?? 'product'}`;
}

function normalizeLimit(value: number | undefined): number {
  if (value === undefined) {
    return DEFAULT_LIMIT;
  }
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    throw new DomainError('bad_request', `limit must be between 1 and ${MAX_LIMIT}`, 400);
  }
  return value;
}

function normalizeOffset(value: number | undefined): number {
  if (value === undefined) {
    return 0;
  }
  if (!Number.isInteger(value) || value < 0) {
    throw new DomainError('bad_request', 'offset must be a nonnegative integer', 400);
  }
  return value;
}

function buildListOrdersFilter(input: ListOrdersInput, companyId: string): FilterQuery<Order> {
  const filter: FilterQuery<Order> = { companyId };
  const customerEmail = optionalLowercaseString(input.customerEmail, 'customerEmail');
  const orderNumber = optionalUppercaseString(input.orderNumber, 'orderNumber');
  const createdRange = buildCreatedAtRange(input.createdFrom, input.createdTo);

  if (input.status) {
    filter.status = input.status;
  }
  if (input.paymentStatus) {
    filter['payment.status'] = input.paymentStatus;
  }
  if (input.inventoryStatus) {
    filter.inventoryStatus = input.inventoryStatus;
  }
  if (customerEmail) {
    filter.$or = [{ 'customer.normalizedEmail': customerEmail }, { 'customer.email': customerEmail }];
  }
  if (orderNumber) {
    filter.orderNumber = orderNumber;
  }
  if (createdRange) {
    filter.createdAt = createdRange;
  }

  return filter;
}

function buildCreatedAtRange(
  createdFrom: string | undefined,
  createdTo: string | undefined,
): { $gte?: Date; $lte?: Date } | undefined {
  if (!createdFrom && !createdTo) {
    return undefined;
  }

  const range: { $gte?: Date; $lte?: Date } = {};
  if (createdFrom) {
    range.$gte = parseIsoDateTime(createdFrom, 'createdFrom');
  }
  if (createdTo) {
    range.$lte = parseIsoDateTime(createdTo, 'createdTo');
  }
  if (range.$gte && range.$lte && range.$gte.getTime() > range.$lte.getTime()) {
    throw new DomainError('bad_request', 'createdFrom must be before or equal to createdTo', 400);
  }

  return range;
}

function parseIsoDateTime(value: string, field: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError('bad_request', `${field} must be a valid ISO date-time`, 400);
  }
  return date;
}

function buildListOrdersSort(input: ListOrdersInput): Record<string, SortOrder> {
  const sortBy = input.sortBy ?? 'createdAt';
  const sortDirection = normalizeSortDirection(input.sortDirection);
  return { [LIST_ORDER_SORT_PATHS[sortBy]]: sortDirection };
}

function normalizeSortDirection(value: ListOrdersSortDirection | undefined): SortOrder {
  if (value === undefined || value === 'desc') {
    return -1;
  }
  if (value === 'asc') {
    return 1;
  }
  throw new DomainError('bad_request', 'sortDirection must be asc or desc', 400);
}

function optionalLowercaseString(value: string | undefined, field: string): string | undefined {
  return optionalString(value, field)?.toLowerCase();
}

function optionalUppercaseString(value: string | undefined, field: string): string | undefined {
  return optionalString(value, field)?.toUpperCase();
}

function multiplyMoney(unitPrice: Money, quantity: number): Money {
  const amount = unitPrice.amount * quantity;
  if (!Number.isSafeInteger(amount)) {
    throw new DomainError('amount_overflow', 'order line total is too large', 400);
  }
  return { amount, currency: unitPrice.currency };
}

function addAmounts(left: number, right: number): number {
  const total = left + right;
  if (!Number.isSafeInteger(total)) {
    throw new DomainError('amount_overflow', 'order total is too large', 400);
  }
  return total;
}

async function withMongoErrorMapping<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    throw mapMongoError(err);
  }
}

function mapMongoError(err: unknown): unknown {
  if (err instanceof DomainError) {
    return err;
  }
  if (isDuplicateKeyError(err)) {
    return new ConflictError('order already exists');
  }
  if (err instanceof mongoose.Error.ValidationError) {
    return new DomainError('validation_error', 'invalid order data', 400, validationErrorDetails(err));
  }
  if (isMongoUnavailableError(err)) {
    return new DomainError('database_unavailable', 'order database is unavailable', 503);
  }
  return err;
}

function validationErrorDetails(err: mongoose.Error.ValidationError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const [path, issue] of Object.entries(err.errors)) {
    details[path] = issue.message;
  }
  return details;
}

function isDuplicateKeyError(err: unknown): boolean {
  return isRecord(err) && err.code === 11000;
}

function isIdempotencyDuplicateError(err: unknown, companyId: string, idempotencyKey: string): boolean {
  if (!isDuplicateKeyError(err) || !isRecord(err)) {
    return false;
  }

  const keyValue = err.keyValue;
  if (isRecord(keyValue)) {
    return keyValue.companyId === companyId && keyValue.idempotencyKey === idempotencyKey;
  }

  const keyPattern = err.keyPattern;
  if (isRecord(keyPattern) && 'companyId' in keyPattern && 'idempotencyKey' in keyPattern) {
    return true;
  }

  const message = getErrorMessage(err);
  return message.includes('companyId') && message.includes('idempotencyKey');
}

function isOrderNumberDuplicateError(err: unknown, orderNumber: string): boolean {
  if (!isDuplicateKeyError(err) || !isRecord(err)) {
    return false;
  }

  const keyValue = err.keyValue;
  if (isRecord(keyValue)) {
    return keyValue.orderNumber === orderNumber;
  }

  const keyPattern = err.keyPattern;
  if (isRecord(keyPattern) && 'orderNumber' in keyPattern) {
    return true;
  }

  return getErrorMessage(err).includes('orderNumber');
}

function isMongoUnavailableError(err: unknown): boolean {
  const name = getErrorName(err);
  if (
    name === 'MongoNetworkError' ||
    name === 'MongoNetworkTimeoutError' ||
    name === 'MongoNotConnectedError' ||
    name === 'MongoServerSelectionError' ||
    name === 'MongoTopologyClosedError' ||
    name === 'MongoTimeoutError' ||
    name === 'MongooseServerSelectionError'
  ) {
    return true;
  }

  return name === 'MongooseError' && getErrorMessage(err).includes('buffering timed out');
}

function getErrorName(err: unknown): string {
  return isRecord(err) && typeof err.name === 'string' ? err.name : '';
}

function getErrorMessage(err: unknown): string {
  return isRecord(err) && typeof err.message === 'string' ? err.message : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function assertPaymentAllowsOrderStatus(order: OrderDocument, nextStatus: OrderStatus): void {
  if (nextStatus !== 'paid') {
    return;
  }

  const paymentStatus = order.payment?.status ?? 'unpaid';
  if (paymentStatus === 'paid') {
    return;
  }

  throw new DomainError('payment_required', 'order cannot be marked paid until payment is paid', 400, {
    orderStatus: order.status,
    paymentStatus,
  });
}

function timelineActor(actorId: string | undefined): { actorType: 'company'; actorId: string } | Record<string, never> {
  return actorId ? { actorType: 'company', actorId } : {};
}

type PlainOrder = Omit<Order, 'inventoryStatus' | 'payment' | 'refundRequired' | 'refundStatus' | 'timeline'> & {
  _id?: unknown;
  __v?: unknown;
  inventoryStatus?: Order['inventoryStatus'];
  payment?: Order['payment'];
  refundRequired?: Order['refundRequired'];
  refundStatus?: Order['refundStatus'];
  timeline?: Order['timeline'];
};

type SerializableOrder = OrderDocument | PlainOrder;

function toOrder(document: SerializableOrder): Order {
  const order = toPlainOrder(document);
  const inventoryStatus = order.inventoryStatus ?? 'not_required';
  const payment = order.payment ?? { status: 'unpaid' as const };
  const refundRequired = order.refundRequired ?? false;
  const refundStatus = order.refundStatus ?? 'not_required';
  const timeline = order.timeline ?? [];
  delete order._id;
  delete order.__v;
  delete order.idempotencyKey;
  delete order.requestHash;
  return { ...order, inventoryStatus, payment, refundRequired, refundStatus, timeline };
}

function toPlainOrder(document: SerializableOrder): PlainOrder {
  if (hasToObject(document)) {
    return document.toObject({ versionKey: false }) as PlainOrder;
  }
  return { ...document };
}

function hasToObject(value: unknown): value is { toObject: (options: { versionKey: false }) => unknown } {
  return typeof value === 'object' && value !== null && 'toObject' in value && typeof value.toObject === 'function';
}
