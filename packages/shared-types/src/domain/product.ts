import { z } from 'zod';

export const Money = z.object({
  amount: z.number().int(),
  currency: z.string().length(3),
});
export type Money = z.infer<typeof Money>;

export const Product = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  sku: z.string(),
  name: z.string(),
  description: z.string(),
  price: Money,
  stock: z.number().int().nonnegative(),
  lowStockThreshold: z.number().int().nonnegative().default(5),
  images: z.array(z.string().url()).default([]),
  categoryIds: z.array(z.string().uuid()).default([]),
  isActive: z.boolean().default(true),
  createdAt: z.date(),
});
export type Product = z.infer<typeof Product>;
