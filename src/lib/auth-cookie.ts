import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';

export const AUTH_COOKIE_NAME = 'shiftkit_session';

/**
 * Frontend proxar API same-origin (/api-proxy → Railway), så cookien är first-party.
 * SameSite=Lax räcker då och fungerar i Safari (till skillnad från cross-site None).
 */
function authCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: true, // funkar på localhost i moderna webbläsare
    sameSite: 'lax',
    path: '/',
    maxAge: env.JWT_EXPIRES_IN_SECONDS * 1000,
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, authCookieOptions());
}

export function clearAuthCookie(res: Response): void {
  const base = { httpOnly: true, secure: true, path: '/' } as const;
  // Rensa både Lax (nu) och ev. äldre SameSite=None från cross-origin-eran
  res.clearCookie(AUTH_COOKIE_NAME, { ...base, sameSite: 'lax' });
  res.clearCookie(AUTH_COOKIE_NAME, { ...base, sameSite: 'none' });
}
