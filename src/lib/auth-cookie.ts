import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';

export const AUTH_COOKIE_NAME = 'shiftkit_session';

function authCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: true, // Krävs för SameSite=None; funkar på localhost i moderna webbläsare
    sameSite: 'none',
    path: '/',
    maxAge: env.JWT_EXPIRES_IN_SECONDS * 1000,
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, authCookieOptions());
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });
}
