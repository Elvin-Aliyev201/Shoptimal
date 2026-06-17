import { z } from 'zod';
import { Money } from './product.js';

export const OrderStatus = z.enum([
  'pending',
  'confirmed',
  'paid',
  'shipped',
  'delivered',
  'cancelled',
]);
export type OrderStatus = z.infer<typeof OrderStatus>;

export const OrderItem = z.object({
  productId: z.string().uuid(),
  qty: z.number().int().positive(),
  unitPrice: Money,
});
export type OrderItem = z.infer<typeof OrderItem>;

export const Order = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  customerId: z.string().uuid().nullable(),
  conversationId: z.string().nullable(),
  status: OrderStatus,
  items: z.array(OrderItem),
  total: Money,
  shippingAddress: z.string().nullable(),
  createdAt: z.date(),
});
export type Order = z.infer<typeof Order>;
