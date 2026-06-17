import jwt, { type SignOptions } from "jsonwebtoken";
import type { NextFunction, Request, Response } from "express";

// Token payload — must match what `auth-service` issues.
// Keep in sync with apps/auth-service/src/lib/jwt.ts.
export type UserType = "user" | "company";

export interface AuthTokenPayload {
  sub: string;
  email: string;
  userType: UserType;
  companyId: string | null;
}

declare module "express" {
  interface Request {
    user?: AuthTokenPayload;
  }
}

export function signToken(payload: AuthTokenPayload, secret: string, expiresIn: string): string {
  return jwt.sign(payload, secret, { expiresIn } as SignOptions);
}

export function verifyToken(token: string, secret: string): AuthTokenPayload {
  return jwt.verify(token, secret) as AuthTokenPayload;
}

export function requireAuth(secret: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      res.status(401).json({ error: 'unauthorized', message: 'missing bearer token' });
      return;
    }
    try {
      req.user = verifyToken(header.slice(7), secret);
      next();
    } catch {
      res.status(401).json({ error: 'unauthorized', message: 'invalid or expired token' });
    }
  };
}

export function requireUserType(...types: UserType[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    if (!types.includes(req.user.userType)) {
      res.status(403).json({ error: 'forbidden', message: `requires userType: ${types.join('|')}` });
      return;
    }
    next();
  };
}

export function requireCompany() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    if (!req.user.companyId) {
      res.status(403).json({ error: 'no_company', message: 'create a company first' });
      return;
    }
    next();
  };
}
