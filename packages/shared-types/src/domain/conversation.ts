import { z } from 'zod';
import { MessengerChannel } from './company.js';

export const MessageRole = z.enum(['customer', 'ai', 'human_agent', 'system']);
export type MessageRole = z.infer<typeof MessageRole>;

export const ConversationMessage = z.object({
  id: z.string(),
  role: MessageRole,
  content: z.string(),
  metadata: z.record(z.unknown()).default({}),
  createdAt: z.date(),
});
export type ConversationMessage = z.infer<typeof ConversationMessage>;

export const Conversation = z.object({
  id: z.string(),
  companyId: z.string().uuid(),
  channel: MessengerChannel,
  externalCustomerId: z.string(),
  customerName: z.string().nullable(),
  status: z.enum(['active', 'paused', 'closed']).default('active'),
  messages: z.array(ConversationMessage),
  updatedAt: z.date(),
});
export type Conversation = z.infer<typeof Conversation>;
