import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { createLogger } from '@shoptimal/shared-logger';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export interface ResponseLogContext {
  companyId?: string;
  orderId?: string;
  orderNumber?: string;
}

const log = createLogger('order-service:requests');
const REQUEST_ID_HEADER = 'X-Request-Id';
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._~:-]+$/;
const MAX_REQUEST_ID_LENGTH = 128;

export const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const requestId = normalizeRequestId(req.get(REQUEST_ID_HEADER)) ?? randomUUID();
  req.requestId = requestId;
  res.setHeader(REQUEST_ID_HEADER, requestId);
  next();
};

export const requestLoggingMiddleware: RequestHandler = (req, res, next) => {
  const startedAt = process.hrtime.bigint();
  log.info(requestLogContext(req, res), 'request started');

  res.on('finish', () => {
    const context = requestLogContext(req, res, startedAt);
    if (res.statusCode >= 400) {
      const level = res.statusCode >= 500 ? 'error' : 'warn';
      log[level](context, 'request failed');
      return;
    }

    log.info(context, 'request completed');
  });

  next();
};

export function setResponseLogContext(res: Response, context: ResponseLogContext): void {
  setLocal(res, 'companyId', context.companyId);
  setLocal(res, 'orderId', context.orderId);
  setLocal(res, 'orderNumber', context.orderNumber);
}

export function requestContextForError(req: Request): {
  requestId?: string;
  method: string;
  path: string;
  companyId?: string;
  userId?: string;
} {
  return {
    ...(req.requestId ? { requestId: req.requestId } : {}),
    method: req.method,
    path: req.path,
    ...authContext(req),
  };
}

function requestLogContext(
  req: Request,
  res: Response,
  startedAt?: bigint,
): {
  requestId?: string;
  method: string;
  path: string;
  statusCode?: number;
  durationMs?: number;
  companyId?: string;
  userId?: string;
  orderId?: string;
  orderNumber?: string;
} {
  return {
    ...(req.requestId ? { requestId: req.requestId } : {}),
    method: req.method,
    path: req.path,
    ...(startedAt ? { statusCode: res.statusCode, durationMs: durationMs(startedAt) } : {}),
    ...authContext(req),
    ...responseLogContext(res),
  };
}

function normalizeRequestId(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.length > MAX_REQUEST_ID_LENGTH || !REQUEST_ID_PATTERN.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

function authContext(req: Request): { companyId?: string; userId?: string } {
  const companyId = safeString(req.user?.companyId);
  const userId = safeString(req.user?.sub);
  return {
    ...(companyId ? { companyId } : {}),
    ...(userId ? { userId } : {}),
  };
}

function responseLogContext(res: Response): ResponseLogContext {
  return {
    ...(safeString(res.locals.companyId) ? { companyId: safeString(res.locals.companyId) } : {}),
    ...(safeString(res.locals.orderId) ? { orderId: safeString(res.locals.orderId) } : {}),
    ...(safeString(res.locals.orderNumber) ? { orderNumber: safeString(res.locals.orderNumber) } : {}),
  };
}

function setLocal(res: Response, key: keyof ResponseLogContext, value: string | undefined): void {
  if (value) {
    res.locals[key] = value;
  }
}

function safeString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function durationMs(startedAt: bigint): number {
  const elapsedNs = process.hrtime.bigint() - startedAt;
  return Math.round(Number(elapsedNs) / 1_000_000);
}
