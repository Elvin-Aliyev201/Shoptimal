import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError, z } from 'zod';
import { loadEnv } from '@shoptimal/shared-config';
import { createLogger } from '@shoptimal/shared-logger';
import { errorHandler } from '@shoptimal/shared-errors';
import { requireAuth } from '@shoptimal/shared-auth';
import { companiesRouter } from './routes/companies.js';
import { productsRouter } from './routes/products.js';
import { variantsRouter } from './routes/variants.js';
import { categoriesRouter } from './routes/categories.js';
import { attributesRouter } from './routes/attributes.js';
import { searchRouter } from './routes/search.js';
import { mountSwagger } from './openapi.js';
import { ensureIndex } from './lib/es.js';

const env = loadEnv(
  z.object({
    CATALOG_PORT: z.coerce.number().default(4002),
    ELASTICSEARCH_URL: z.string().default('http://shoptimal-elasticsearch:9200'),
    JWT_SECRET: z.string().min(1, 'JWT_SECRET is required'),
  }),
);
const log = createLogger('catalog-service');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_req, res) => res.json({ ok: true, service: 'catalog' }));
mountSwagger(app);

// Public read endpoints (storefronts + AI search) — no auth required.
app.use('/companies', companiesRouter);
app.use('/search', searchRouter);

// Authenticated endpoints below — JWT issued by auth-service.
app.use('/products', requireAuth(env.JWT_SECRET), productsRouter);
app.use('/products', requireAuth(env.JWT_SECRET), variantsRouter); // mounted under /products/:id/variants
app.use('/categories', requireAuth(env.JWT_SECRET), categoriesRouter);
app.use('/attributes', requireAuth(env.JWT_SECRET), attributesRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'validation_error',
      message: 'invalid request body',
      details: err.flatten(),
    });
    return;
  }
  next(err);
});

app.use(errorHandler);

ensureIndex().catch((err) => log.warn({ err }, 'ES ensureIndex failed at boot — search will be degraded'));

app.listen(env.CATALOG_PORT, () => log.info(`catalog-service on :${env.CATALOG_PORT}`));
