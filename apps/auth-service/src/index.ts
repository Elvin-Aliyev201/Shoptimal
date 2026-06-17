import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createLogger } from '@shoptimal/shared-logger';
import { errorHandler } from '@shoptimal/shared-errors';
import { ZodError } from 'zod';
import { authRouter } from './routes/auth.js';
import { meRouter } from './routes/me.js';
import { mountSwagger } from './openapi.js';
import { env } from './lib/env.js';

const log = createLogger('auth-service');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true, service: 'auth' }));
mountSwagger(app);

app.use('/me', meRouter);
app.use('/', authRouter);

app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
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

app.listen(env.AUTH_PORT, () => log.info(`auth-service on :${env.AUTH_PORT}`));
