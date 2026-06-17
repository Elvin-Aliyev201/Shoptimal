import { z } from 'zod';
import { MessengerChannel } from '../domain/company.js';

export const EventName = z.enum([
  'message.received',
  'message.outgoing',
  'order.created',
  'order.status_changed',
  'stock.low',
  'product.upserted',
]);
export type EventName = z.infer<typeof EventName>;

export const MessageReceivedPayload = z.object({
  conversationId: z.string(),
  companyId: z.string().uuid(),
  channel: MessengerChannel,
  externalCustomerId: z.string(),
  text: z.string(),
  receivedAt: z.string().datetime(),
});
export type MessageReceivedPayload = z.infer<typeof MessageReceivedPayload>;

export const OrderCreatedPayload = z.object({
  orderId: z.string().uuid(),
  companyId: z.string().uuid(),
  total: z.object({ amount: z.number().int(), currency: z.string() }),
});
export type OrderCreatedPayload = z.infer<typeof OrderCreatedPayload>;

export const StockLowPayload = z.object({
  productId: z.string().uuid(),
  companyId: z.string().uuid(),
  currentStock: z.number().int(),
  threshold: z.number().int(),
});
export type StockLowPayload = z.infer<typeof StockLowPayload>;
