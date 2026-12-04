import type { NextFunction, Request, Response } from 'express';
import { isAllowedOrigin } from '../lib/cors-origin.js';
import { AppError } from './error.middleware.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// Blockera state-changing requests från okänd Origin (cookie-CSRF)
export function requireAllowedOriginMutations(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (SAFE.has(req.method)) {
    next();
    return;
  }

  // Stripe Webhook: ingen cookie-session, egen signatur - hoppa över
  if (req.path === '/billing/webhook' || req.originalUrl.startsWith('/billing/webhook')) {
    next();
    return;
  }

  const origin = req.get('origin');
  if (isAllowedOrigin(origin ?? undefined)) {
    next();
    return;
  }

  next(new AppError(403, 'Ogiltig request origin'));
}
