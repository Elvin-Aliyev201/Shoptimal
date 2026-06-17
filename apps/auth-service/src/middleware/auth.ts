import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError, DomainError } from '@shoptimal/shared-errors';
import type { UserType } from '@shoptimal/db-postgres';
import { verifyToken, type AuthTokenPayload } from '../lib/jwt.js';
import { env } from '../lib/env.js';

declare module 'express' {
  interface Request {
    user?: AuthTokenPayload;
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new UnauthorizedError('missing bearer token');
  }
  try {
    req.user = verifyToken(header.slice(7), env.JWT_SECRET);
    next();
  } catch {
    throw new UnauthorizedError('invalid or expired token');
  }
}

export function requireUserType(...types: UserType[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new UnauthorizedError();
    if (!types.includes(req.user.userType)) {
      throw new DomainError('forbidden', `requires userType: ${types.join('|')}`, 403);
    }
    next();
  };
}
