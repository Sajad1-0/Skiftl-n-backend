import type { NextFunction, Request, Response } from 'express';
import { AUTH_COOKIE_NAME } from '../lib/auth-cookie.js';
import { AppError } from './error.middleware.js';
import { verifySessionToken } from '../modules/auth/auth.service.js';

function readToken(req: Request): string | null {
  const fromCookie = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof fromCookie === 'string' && fromCookie.length > 0) {
    return fromCookie;
  }
  return null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = readToken(req);

  if (!token) {
    next(new AppError(401, 'Inte autentiserad'));
    return;
  }

  try {
    const payload = await verifySessionToken(token);
    req.user = {
      userId: payload.userId,
      email: payload.email,
    };

    next();
  } catch (error) {
    next(error);
  }
}
