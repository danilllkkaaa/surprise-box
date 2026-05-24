import * as crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

export const CSRF_COOKIE = 'csrf_token';
export const CSRF_HEADER = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function createCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return next();

  const path = req.path || req.url;
  if (path.startsWith('/api/v1/auth/') || path.startsWith('/api/v1/webhooks/')) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE];
  const headerToken = req.headers[CSRF_HEADER];
  const submitted = Array.isArray(headerToken) ? headerToken[0] : headerToken;

  if (cookieToken && submitted && cookieToken === submitted) return next();

  return res.status(403).json({
    code: 'CSRF_TOKEN_INVALID',
    message: 'CSRF token is missing or invalid',
  });
}
