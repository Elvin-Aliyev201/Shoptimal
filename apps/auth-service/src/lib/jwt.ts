import jwt, { type SignOptions } from 'jsonwebtoken';
import type { UserType } from '@shoptimal/db-postgres';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  userType: UserType;
  companyId: string | null;
}

export function signToken(payload: AuthTokenPayload, secret: string, expiresIn: string): string {
  return jwt.sign(payload, secret, { expiresIn } as SignOptions);
}

export function verifyToken(token: string, secret: string): AuthTokenPayload {
  return jwt.verify(token, secret) as AuthTokenPayload;
}
