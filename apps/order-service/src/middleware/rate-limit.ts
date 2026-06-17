import type { Request, RequestHandler } from 'express';
import { createLogger } from '@shoptimal/shared-logger';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface FixedWindowRateLimitOptions {
  name: string;
  windowMs: number;
  maxRequests: number;
  keyGenerator: (req: Request) => string;
}

const FALLBACK_IP_KEY = 'unknown-ip';
const MAX_KEY_SEGMENT_LENGTH = 160;
const log = createLogger('order-service:rate-limit');

export function createFixedWindowRateLimiter(options: FixedWindowRateLimitOptions): RequestHandler {
  const buckets = new Map<string, RateLimitBucket>();
  let nextCleanupAt = Date.now() + options.windowMs;

  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextCleanupAt) {
      cleanupExpiredBuckets(buckets, now);
      nextCleanupAt = now + options.windowMs;
    }

    const key = `${safeKeySegment(options.name)}:${safeKeySegment(options.keyGenerator(req))}`;
    const bucket = currentBucket(buckets, key, now, options.windowMs);
    bucket.count += 1;

    if (bucket.count <= options.maxRequests) {
      next();
      return;
    }

    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    log.warn(
      {
        requestId: req.requestId,
        limiter: options.name,
        method: req.method,
        path: req.path,
        retryAfterSeconds,
        ...rateLimitAuthContext(req),
      },
      'rate limit rejected request',
    );
    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(429).json({
      error: 'rate_limited',
      message: 'too many requests',
      ...(req.requestId ? { requestId: req.requestId } : {}),
    });
  };
}

export function publicCheckoutRateLimitKey(req: Request): string {
  const ip = requestIp(req);
  const companySlug = requestCompanySlug(req);
  return companySlug ? `${ip}:company:${companySlug}` : ip;
}

export function authenticatedOrderRateLimitKey(req: Request): string {
  const companyId = safeOptionalKeySegment(req.user?.companyId);
  const actorId = safeOptionalKeySegment(req.user?.sub);

  if (companyId && actorId) {
    return `company:${companyId}:actor:${actorId}`;
  }
  if (companyId) {
    return `company:${companyId}`;
  }
  return requestIp(req);
}

function currentBucket(
  buckets: Map<string, RateLimitBucket>,
  key: string,
  now: number,
  windowMs: number,
): RateLimitBucket {
  const existing = buckets.get(key);
  if (existing && now < existing.resetAt) {
    return existing;
  }

  const nextBucket = { count: 0, resetAt: now + windowMs };
  buckets.set(key, nextBucket);
  return nextBucket;
}

function cleanupExpiredBuckets(buckets: Map<string, RateLimitBucket>, now: number): void {
  for (const [key, bucket] of buckets.entries()) {
    if (now >= bucket.resetAt) {
      buckets.delete(key);
    }
  }
}

function requestIp(req: Request): string {
  return safeOptionalKeySegment(req.ip) ?? FALLBACK_IP_KEY;
}

function requestCompanySlug(req: Request): string | undefined {
  if (!isRecord(req.body)) {
    return undefined;
  }

  return safeOptionalKeySegment(req.body.companySlug);
}

function safeOptionalKeySegment(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  return safeKeySegment(trimmed.toLowerCase());
}

function safeKeySegment(value: string): string {
  return value.slice(0, MAX_KEY_SEGMENT_LENGTH).replace(/[^a-z0-9._~:-]/gi, '_');
}

function rateLimitAuthContext(req: Request): { companyId?: string; userId?: string } {
  const companyId = safeOptionalKeySegment(req.user?.companyId);
  const userId = safeOptionalKeySegment(req.user?.sub);
  return {
    ...(companyId ? { companyId } : {}),
    ...(userId ? { userId } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
