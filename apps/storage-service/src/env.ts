import { loadEnv } from '@shoptimal/shared-config';
import { z } from 'zod';

export const env = loadEnv(
  z.object({
    STORAGE_PORT: z.coerce.number().default(4006),
    STORAGE_DIR: z.string().default('/data'),
    STORAGE_PUBLIC_URL: z.string().url().default('https://storage.shoptimal.holy-water.app'),
    MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
    JWT_SECRET: z.string().min(1, 'JWT_SECRET is required'),
  }),
);
