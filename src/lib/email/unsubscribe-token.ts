// src/lib/email/unsubscribe-token.ts
import jwt from 'jsonwebtoken';

import { env } from '../../config/env.js';
import { AppError } from '../../middleware/error.middleware.js';

const PURPOSE = 'marketing_opt_out' as const;

interface UnsubscribePayload {
  userId: string;
  purpose: typeof PURPOSE;
}

export function signMarketingUnsubscribeToken(userId: string): string {
  return jwt.sign({ userId, purpose: PURPOSE } satisfies UnsubscribePayload, env.JWT_SECRET, {
    expiresIn: '90d',
  });
}

export function verifyMarketingUnsubscribeToken(token: string): string {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded !== 'object' || decoded === null) {
      throw new AppError(400, 'Ogiltig avregistreringslänk');
    }
    if (!('purpose' in decoded) || decoded.purpose !== PURPOSE) {
      throw new AppError(400, 'Ogiltig avregistreringslänk');
    }
    if (!('userId' in decoded) || typeof decoded.userId !== 'string') {
      throw new AppError(400, 'Ogiltig avregistreringslänk');
    }
    return decoded.userId;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, 'Ogiltig eller utgången avregistreringslänk');
  }
}
