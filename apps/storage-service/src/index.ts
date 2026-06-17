import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createLogger } from '@shoptimal/shared-logger';
import { errorHandler } from '@shoptimal/shared-errors';
import { requireAuth, requireCompany } from '@shoptimal/shared-auth';
import { env } from './env.js';
import { uploadRouter, publicFileRouter } from './routes/upload.js';
import fs from 'node:fs/promises';

const log = createLogger('storage-service');

await fs.mkdir(env.STORAGE_DIR, { recursive: true });

const app = express();
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());

app.get('/health', (_req, res) => res.json({ ok: true, service: 'storage' }));

// Public file serving (no auth) — Traefik routes to here.
app.use('/file', publicFileRouter);

// Authenticated upload + delete
app.use('/uploads', requireAuth(env.JWT_SECRET), requireCompany(), uploadRouter);

app.use(errorHandler);

app.listen(env.STORAGE_PORT, () =>
  log.info(`storage-service on :${env.STORAGE_PORT}, files at ${env.STORAGE_DIR}`),
);
