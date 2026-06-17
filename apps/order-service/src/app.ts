import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { createLogger } from '@shoptimal/shared-logger';
import { DomainError } from '@shoptimal/shared-errors';
import { ordersRouter } from './routes/orders.js';
import { healthRouter } from './routes/health.js';
import { mountSwagger } from './openapi.js';
import {
  requestContextForError,
  requestIdMiddleware,
  requestLoggingMiddleware,
} from './middleware/request-context.js';

const log = createLogger('order-service');

export function createApp(): express.Express {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(requestLoggingMiddleware);
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors());
  app.use(express.json());

  app.use('/', healthRouter);
  mountSwagger(app);
  app.use('/', ordersRouter);

  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof ZodError) {
      log.warn(
        {
          ...requestContextForError(req),
          validation: err.flatten(),
        },
        'request validation failed',
      );
      res.status(400).json({
        error: 'validation_error',
        message: 'invalid request',
        ...(req.requestId ? { requestId: req.requestId } : {}),
        details: err.flatten(),
      });
      return;
    }
    next(err);
  });

  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof DomainError) {
      res.status(err.status).json({
        error: err.code,
        message: err.message,
        ...(req.requestId ? { requestId: req.requestId } : {}),
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
      return;
    }

    log.error({ ...requestContextForError(req), err }, 'unhandled request error');
    res.status(500).json({
      error: 'internal_error',
      message: 'something went wrong',
      ...(req.requestId ? { requestId: req.requestId } : {}),
    });
  });

  return app;
}
