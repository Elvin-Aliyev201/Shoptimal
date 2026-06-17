import 'dotenv/config';
import { z } from 'zod';

const base = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  POSTGRES_URL: z.string().optional(),
  JWT_SECRET: z.string().optional(),
});

export type BaseEnv = z.infer<typeof base>;

export function loadEnv<T extends z.ZodTypeAny>(schema: T): z.infer<T> {
  const merged = base.merge(schema as unknown as z.AnyZodObject);
  const declared: Record<string, string | undefined> = {};
  for (const key of Object.keys((merged as z.AnyZodObject).shape)) {
    declared[key] = process.env[key];
  }
  const result = merged.safeParse(declared);
  if (!result.success) {
    console.error('Invalid environment:', result.error.flatten().fieldErrors);
    process.exit(1);
  }
  return result.data as z.infer<T>;
}

export { z };
