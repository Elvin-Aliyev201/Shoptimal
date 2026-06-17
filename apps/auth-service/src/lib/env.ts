import { loadEnv, z } from '@shoptimal/shared-config';

export const env = loadEnv(
  z.object({
    AUTH_PORT: z.coerce.number().default(4001),
    JWT_SECRET: z.string().min(8, 'JWT_SECRET is required'),
    JWT_ACCESS_TTL: z.string().default('7d'),
    RESEND_API_KEY: z.string().optional(),
    RESEND_FROM: z.string().optional(),
  }),
);

export type AuthEnv = typeof env;
