import { DomainError } from '@shoptimal/shared-errors';
import { OrderNumberCounterModel } from '../models/order.model.js';

const COUNTER_RETRY_LIMIT = 3;

export async function generateOrderNumber(now = new Date()): Promise<string> {
  const year = now.getUTCFullYear();
  const key = `orders:${year}`;

  for (let attempt = 1; attempt <= COUNTER_RETRY_LIMIT; attempt += 1) {
    try {
      const counter = await OrderNumberCounterModel.findOneAndUpdate(
        { key },
        { $inc: { sequence: 1 } },
        { new: true, runValidators: true, upsert: true },
      ).exec();

      if (!counter) {
        throw new DomainError('order_number_unavailable', 'could not allocate an order number', 503);
      }

      return formatOrderNumber(year, counter.sequence);
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        if (attempt < COUNTER_RETRY_LIMIT) {
          continue;
        }
        throw new DomainError('order_number_unavailable', 'could not allocate an order number', 503);
      }
      throw err;
    }
  }

  throw new DomainError('order_number_unavailable', 'could not allocate an order number', 503);
}

export function formatOrderNumber(year: number, sequence: number): string {
  return `ORD-${year}-${String(sequence).padStart(6, '0')}`;
}

function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && 'code' in err && err.code === 11000;
}
