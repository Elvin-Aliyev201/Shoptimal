import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { z } from 'zod';
import { loadEnv } from '@shoptimal/shared-config';
import { createLogger } from '@shoptimal/shared-logger';
import { errorHandler } from '@shoptimal/shared-errors';
import { dashboardRouter } from './routes/dashboard.js';
import { mountSwagger } from './openapi.js';

const env = loadEnv(z.object({ ANALYTICS_PORT: z.coerce.number().default(4005) }));
const log = createLogger('analytics-service');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true, service: 'analytics' }));
mountSwagger(app);
app.use('/dashboard', dashboardRouter);

app.use(errorHandler);
app.listen(env.ANALYTICS_PORT, () => log.info(`analytics-service on :${env.ANALYTICS_PORT}`));
