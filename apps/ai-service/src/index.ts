import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { z } from 'zod';
import { loadEnv } from '@shoptimal/shared-config';
import { createLogger } from '@shoptimal/shared-logger';
import { errorHandler } from '@shoptimal/shared-errors';
import { whatsappRouter } from './adapters/whatsapp/router.js';
import { instagramRouter } from './adapters/instagram/router.js';
import { telegramRouter } from './adapters/telegram/router.js';
import { sendRouter } from './routes/send.js';
import { mountSwagger } from './openapi.js';

const env = loadEnv(
  z.object({
    AI_PORT: z.coerce.number().default(4004),
    CATALOG_URL: z.string().default('http://shoptimal-catalog:4002'),
    ORDER_URL: z.string().default('http://shoptimal-order:4003'),
    WEB_URL: z.string().default('https://shoptimal.holy-water.app'),
  }),
);
const log = createLogger('ai-service');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ verify: (req, _res, buf) => ((req as never as { rawBody: Buffer }).rawBody = buf) }));

app.get('/health', (_req, res) => res.json({ ok: true, service: 'ai' }));
mountSwagger(app);

// Inbound messenger webhooks (handled by ai-service directly — no separate messenger app)
app.use('/webhooks/whatsapp', whatsappRouter);
app.use('/webhooks/instagram', instagramRouter);
app.use('/webhooks/telegram', telegramRouter);

// Outbound — used by ai-service itself OR by other services that want to push a message
app.use('/send', sendRouter);

app.use(errorHandler);
app.listen(env.AI_PORT, () => log.info(`ai-service on :${env.AI_PORT}`));
