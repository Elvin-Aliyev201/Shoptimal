import type {
  CancellationType,
  InventoryStatus,
  OrderStatus,
  OrderTimelineActorType,
  OrderTimelineEvent,
  OrderTimelineEventType,
  OrderTimelineMetadata,
  PaymentStatus,
  RefundStatus,
} from '../models/order.model.js';

export interface TimelineActor {
  actorType?: OrderTimelineActorType;
  actorId?: string;
}

export interface CreateTimelineEventInput extends TimelineActor {
  type: OrderTimelineEventType;
  message: string;
  createdAt?: Date;
  metadata?: OrderTimelineMetadata;
}

export function createTimelineEvent(input: CreateTimelineEventInput): OrderTimelineEvent {
  return {
    type: input.type,
    message: input.message,
    createdAt: input.createdAt ?? new Date(),
    ...(input.actorType ? { actorType: input.actorType } : {}),
    ...(input.actorId ? { actorId: input.actorId } : {}),
    ...(input.metadata && Object.keys(input.metadata).length > 0 ? { metadata: input.metadata } : {}),
  };
}

export function orderCreatedEvent(input: TimelineActor & { createdAt: Date; orderNumber?: string }): OrderTimelineEvent {
  return createTimelineEvent({
    type: 'order_created',
    message: 'Order created',
    createdAt: input.createdAt,
    actorType: input.actorType,
    actorId: input.actorId,
    metadata: {
      ...(input.orderNumber ? { orderNumber: input.orderNumber } : {}),
    },
  });
}

export function statusChangedEvent(
  input: TimelineActor & { from: OrderStatus; to: OrderStatus; createdAt: Date },
): OrderTimelineEvent {
  return createTimelineEvent({
    type: 'status_changed',
    message: `Order status changed from ${input.from} to ${input.to}`,
    createdAt: input.createdAt,
    actorType: input.actorType,
    actorId: input.actorId,
    metadata: {
      from: input.from,
      to: input.to,
    },
  });
}

export function paymentStatusChangedEvent(
  input: TimelineActor & { from: PaymentStatus; to: PaymentStatus; createdAt: Date },
): OrderTimelineEvent {
  return createTimelineEvent({
    type: 'payment_status_changed',
    message: `Payment status changed from ${input.from} to ${input.to}`,
    createdAt: input.createdAt,
    actorType: input.actorType,
    actorId: input.actorId,
    metadata: {
      from: input.from,
      to: input.to,
    },
  });
}

export function cancelledEvent(
  input: TimelineActor & { cancellationType: CancellationType; refundRequired: boolean; createdAt: Date },
): OrderTimelineEvent {
  return createTimelineEvent({
    type: 'cancelled',
    message: 'Order cancelled',
    createdAt: input.createdAt,
    actorType: input.actorType,
    actorId: input.actorId,
    metadata: {
      cancellationType: input.cancellationType,
      refundRequired: input.refundRequired,
    },
  });
}

export function refundRequiredEvent(input: TimelineActor & { refundStatus: RefundStatus; createdAt: Date }): OrderTimelineEvent {
  return createTimelineEvent({
    type: 'refund_required',
    message: 'Refund required',
    createdAt: input.createdAt,
    actorType: input.actorType,
    actorId: input.actorId,
    metadata: {
      refundRequired: true,
      refundStatus: input.refundStatus,
    },
  });
}

export function inventoryStatusChangedEvent(
  input: TimelineActor & { from?: InventoryStatus; to: InventoryStatus; createdAt: Date },
): OrderTimelineEvent {
  return createTimelineEvent({
    type: 'inventory_status_changed',
    message: input.from
      ? `Inventory status changed from ${input.from} to ${input.to}`
      : `Inventory status set to ${input.to}`,
    createdAt: input.createdAt,
    actorType: input.actorType,
    actorId: input.actorId,
    metadata: {
      ...(input.from ? { from: input.from } : {}),
      to: input.to,
    },
  });
}
