import { Router, type Router as ExpressRouter } from 'express';
import { createLogger } from '@shoptimal/shared-logger';
import { isMongoReady } from '../db/mongo.js';

const log = createLogger('order-service:health');
const SERVICE_NAME = 'order-service';

type HealthCheckStatus = 'ok' | 'failed';

interface ReadinessChecks {
  mongo: HealthCheckStatus;
  config: 'ok';
}

export const healthRouter: ExpressRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: SERVICE_NAME,
    status: 'alive',
  });
});

healthRouter.get('/ready', (req, res) => {
  const mongoReady = isMongoReady();
  const checks: ReadinessChecks = {
    mongo: mongoReady ? 'ok' : 'failed',
    config: 'ok',
  };

  if (mongoReady) {
    res.json({
      ok: true,
      service: SERVICE_NAME,
      status: 'ready',
      checks,
    });
    return;
  }

  log.warn({ requestId: req.requestId, checks }, 'readiness check failed');
  res.status(503).json({
    ok: false,
    service: SERVICE_NAME,
    status: 'not_ready',
    checks,
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
});
