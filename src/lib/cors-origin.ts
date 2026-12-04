import { env } from '../config/env.js';

export function getAllowedOrigins(): string[] {
  const fromEnv = new URL(env.FRONTEND_URL).origin;
  const origins = new Set<string>([fromEnv, 'https://shiftkit.se', 'https://www.shiftkit.se']);

  if (env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
  }

  return [...origins];
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return false;

  return getAllowedOrigins().includes(origin);
}
