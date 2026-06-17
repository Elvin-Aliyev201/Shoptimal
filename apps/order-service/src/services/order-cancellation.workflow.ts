import { DomainError } from '@shoptimal/shared-errors';
import type { CancellationType, OrderStatus, PaymentStatus, RefundStatus } from '../models/order.model.js';

const CANCELLABLE_ORDER_STATUSES = ['pending', 'confirmed', 'paid'] as const satisfies readonly OrderStatus[];
const DEFAULT_CANCELLATION_TYPE: CancellationType = 'company_action';

export interface CancellationMetadataInput {
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  reason?: string;
  cancelledBy?: string;
  cancellationType?: CancellationType;
  cancelledAt?: Date;
}

export interface CancellationMetadata {
  cancelledAt: Date;
  cancelledBy?: string;
  cancellationReason?: string;
  cancellationType: CancellationType;
  refundRequired: boolean;
  refundStatus: RefundStatus;
}

export function buildCancellationMetadata(input: CancellationMetadataInput): CancellationMetadata {
  assertCancellableOrderStatus(input.orderStatus);

  const refundRequired = input.paymentStatus === 'paid';
  return {
    cancelledAt: input.cancelledAt ?? new Date(),
    ...(input.cancelledBy ? { cancelledBy: input.cancelledBy } : {}),
    ...(input.reason ? { cancellationReason: input.reason } : {}),
    cancellationType: input.cancellationType ?? DEFAULT_CANCELLATION_TYPE,
    refundRequired,
    refundStatus: refundRequired ? 'pending' : 'not_required',
  };
}

export function assertCancellableOrderStatus(orderStatus: OrderStatus): void {
  if ((CANCELLABLE_ORDER_STATUSES as readonly OrderStatus[]).includes(orderStatus)) {
    return;
  }

  throw new DomainError('invalid_cancellation', `cannot cancel order from ${orderStatus}`, 400, {
    orderStatus,
    cancellable: CANCELLABLE_ORDER_STATUSES,
  });
}
