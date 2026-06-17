import { createHash } from 'node:crypto';
import { DomainError } from '@shoptimal/shared-errors';
import type { OrderCustomer } from '../models/order.model.js';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._~:-]+$/;
const HASH_VERSION = 1;

export interface CreateOrderHashInput {
  companySlug: string;
  companyId?: string;
  customer?: OrderCustomer;
  items: Array<{
    productRef: string;
    variantId?: string;
    quantity: number;
  }>;
  source?: string;
  shippingAddress?: string;
}

export function normalizeIdempotencyKey(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    throw new DomainError('bad_idempotency_key', 'Idempotency-Key must not be empty', 400);
  }
  if (trimmed.length > 128) {
    throw new DomainError('bad_idempotency_key', 'Idempotency-Key must be at most 128 characters', 400);
  }
  if (!IDEMPOTENCY_KEY_PATTERN.test(trimmed)) {
    throw new DomainError('bad_idempotency_key', 'Idempotency-Key contains unsupported characters', 400);
  }

  return trimmed;
}

export function createOrderRequestHash(input: CreateOrderHashInput): string {
  const canonical = {
    version: HASH_VERSION,
    companySlug: input.companySlug.trim(),
    ...(input.companyId ? { companyId: input.companyId.trim() } : {}),
    items: input.items.map((item) => ({
      productRef: item.productRef.trim(),
      ...(item.variantId ? { variantId: item.variantId.trim() } : {}),
      quantity: item.quantity,
    })),
    ...(input.source ? { source: input.source.trim() } : {}),
    ...(input.customer ? { customerHash: sha256(stableStringify(canonicalCustomerForHash(input.customer))) } : {}),
    ...(input.shippingAddress ? { shippingAddressHash: sha256(input.shippingAddress.trim()) } : {}),
  };

  return sha256(stableStringify(canonical));
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function canonicalCustomerForHash(customer: OrderCustomer): Record<string, string> {
  const userId = customer.userId?.trim();
  const name = customer.name?.trim();
  const normalizedEmail = customer.normalizedEmail?.trim().toLowerCase() ?? customer.email?.trim().toLowerCase();
  const normalizedPhone = customer.normalizedPhone?.trim() ?? normalizePhone(customer.phone);

  return {
    ...(userId ? { userId } : {}),
    ...(name ? { name } : {}),
    ...(normalizedEmail ? { normalizedEmail } : {}),
    ...(normalizedPhone ? { normalizedPhone } : {}),
  };
}

function normalizePhone(phone: string | undefined): string | undefined {
  const trimmed = phone?.trim();
  if (!trimmed) {
    return undefined;
  }

  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[\s().\-/]/g, '').replace(/^\+/, '');
  return hasLeadingPlus ? `+${digits}` : digits;
}

function stableStringify(value: unknown): string {
  if (value === undefined) {
    return 'null';
  }

  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }

  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}
