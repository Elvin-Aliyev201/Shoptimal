import { DomainError } from '@shoptimal/shared-errors';
import type { PaymentStatus } from '../models/order.model.js';

export const PAYMENT_STATUS_TRANSITIONS = {
  unpaid: ['pending', 'paid'],
  pending: ['paid', 'failed'],
  paid: ['refunded', 'partially_refunded'],
  failed: ['pending'],
  refunded: [],
  partially_refunded: ['refunded'],
} as const satisfies Record<PaymentStatus, readonly PaymentStatus[]>;

export function assertPaymentStatusTransition(from: PaymentStatus, to: PaymentStatus): void {
  const allowed = getAllowedPaymentStatusTransitions(from);

  if (allowed.includes(to)) {
    return;
  }

  throw new DomainError('invalid_payment_transition', `cannot transition payment from ${from} to ${to}`, 400, {
    from,
    to,
    allowed,
  });
}

export function getAllowedPaymentStatusTransitions(from: PaymentStatus): readonly PaymentStatus[] {
  return PAYMENT_STATUS_TRANSITIONS[from];
}
