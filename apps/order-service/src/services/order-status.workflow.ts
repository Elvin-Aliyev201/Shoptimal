import { DomainError } from '@shoptimal/shared-errors';
import type { OrderStatus } from '../models/order.model.js';

export const ORDER_STATUS_TRANSITIONS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['paid', 'cancelled'],
  paid: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
} as const satisfies Record<OrderStatus, readonly OrderStatus[]>;

export function assertOrderStatusTransition(from: OrderStatus, to: OrderStatus): void {
  const allowed = getAllowedOrderStatusTransitions(from);

  if (allowed.includes(to)) {
    return;
  }

  throw new DomainError('invalid_status_transition', `cannot transition order from ${from} to ${to}`, 400, {
    from,
    to,
    allowed,
  });
}

export function getAllowedOrderStatusTransitions(from: OrderStatus): readonly OrderStatus[] {
  return ORDER_STATUS_TRANSITIONS[from];
}
