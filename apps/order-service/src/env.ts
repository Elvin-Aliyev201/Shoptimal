import { loadEnv, z } from '@shoptimal/shared-config';

export const env = loadEnv(
  z.object({
    ORDER_PORT: z.coerce.number().int().positive().default(4003),
    MONGODB_URI: z
      .string()
      .min(1, 'MONGODB_URI is required')
      .refine((value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'), {
        message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://',
      }),
    CATALOG_URL: z.string().url().default('http://shoptimal-catalog:4002'),
    JWT_SECRET: z.string().min(8, 'JWT_SECRET is required'),
  }),
);

export type OrderEnv = typeof env;
