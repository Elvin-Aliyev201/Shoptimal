import { z } from 'zod';

export const Company = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  aiPersona: z.string().nullable(),
  policies: z.record(z.string()).default({}),
  createdAt: z.date(),
});
export type Company = z.infer<typeof Company>;

export const MessengerChannel = z.enum(['whatsapp', 'instagram', 'telegram']);
export type MessengerChannel = z.infer<typeof MessengerChannel>;
