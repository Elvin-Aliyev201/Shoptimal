import { DomainError } from '@shoptimal/shared-errors';
import type { OrderCustomer } from '../models/order.model.js';

export function normalizeCustomerSnapshot(customer: OrderCustomer | undefined): OrderCustomer {
  if (!customer) {
    throw new DomainError('customer_required', 'customer with email or phone is required', 400);
  }

  const userId = optionalTrim(customer.userId);
  const name = optionalTrim(customer.name);
  const email = optionalTrim(customer.email)?.toLowerCase();
  const phone = optionalTrim(customer.phone);
  const normalizedPhone = phone ? normalizePhone(phone) : undefined;

  if (!email && !phone) {
    throw new DomainError('customer_contact_required', 'customer must include email or phone', 400);
  }

  return {
    ...(userId ? { userId } : {}),
    ...(name ? { name } : {}),
    ...(email ? { email, normalizedEmail: email } : {}),
    ...(phone ? { phone } : {}),
    ...(normalizedPhone ? { normalizedPhone } : {}),
  };
}

function optionalTrim(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function normalizePhone(phone: string): string {
  const trimmed = phone.trim();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[\s().\-/]/g, '').replace(/^\+/, '');
  return hasLeadingPlus ? `+${digits}` : digits;
}
