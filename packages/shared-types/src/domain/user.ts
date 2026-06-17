import { z } from 'zod';

export const UserRole = z.enum(['owner', 'manager', 'staff', 'customer']);
export type UserRole = z.infer<typeof UserRole>;

export const User = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  role: UserRole,
  companyId: z.string().uuid().nullable(),
  createdAt: z.date(),
});
export type User = z.infer<typeof User>;
