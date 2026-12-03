import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';

import { env } from './config/env.js';
import { AppError, errorHandler } from './middleware/error.middleware.js';
import authRoutes from './modules/auth/auth.routes.js';
import billingRoutes from './modules/billing/billing.routes.js';
import { stripeWebhookController } from './modules/billing/billing.controller.js';
import agreementsRoutes from './modules/collective-agreements/agreements.router.js';
import jobProfileRoutes from './modules/job-profiles/job-profile.routes.js';
import healthRoutes from './routes/health.routes.js';
import shiftsRoutes from './modules/shifts/shifts.routes.js';
import summariesRoutes from './modules/summaries/summaries.routes.js';
import taxSettingsRoutes from './modules/tax-settings/tax-settings.routes.js';
import sickLeaveRoutes from './modules/sick-leave/sick-leave.routes.js';
import salaryGoalRoutes from './modules/salary-goal/salary-goal.routes.js';

/** Origins som får läsa API-svar i webbläsaren (CORS-whitelist). */
function buildAllowedOrigins(): string[] {
  // Origin-header har aldrig path — normalisera FRONTEND_URL till scheme+host+port
  const fromEnv = new URL(env.FRONTEND_URL).origin;

  const origins = new Set<string>([fromEnv, 'https://shiftkit.se', 'https://www.shiftkit.se']);

  if (env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
  }

  return [...origins];
}

export function createApp(): Express {
  const app = express();
  const allowedOrigins = buildAllowedOrigins();

  // Säkerhetsheaders för API (CSP sköts av Next — stäng av här)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginEmbedderPolicy: false,
      // Undvik HSTS på lokal http://localhost under utveckling
      strictTransportSecurity: env.NODE_ENV === 'production',
    }),
  );

  // Global Middleware - låst CORS
  app.use(
    cors({
      origin(origin, callback) {
        // Saknad Origin: curl, Stripe webhook, health — inte webbläsare från annan sajt
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.includes(origin)) {
          callback(null, origin);
          return;
        }
        callback(new AppError(403, 'CORS: origin tillåts inte'));
      },
    }),
  );
  // Stripe webhook FÖRE express.json() — behöver rå body för signaturverifiering
  app.post('/billing/webhook', express.raw({ type: 'application/json' }), stripeWebhookController);
  app.use(express.json());

  //Routes
  app.use('/health', healthRoutes);
  app.use('/auth', authRoutes);
  app.use('/billing', billingRoutes);
  app.use('/collective-agreements', agreementsRoutes);
  app.use('/job-profiles', jobProfileRoutes);
  app.use('/salary-goal', salaryGoalRoutes);
  app.use('/shifts', shiftsRoutes);
  app.use('/sick-leave', sickLeaveRoutes);
  app.use('/summaries', summariesRoutes);
  app.use('/tax-settings', taxSettingsRoutes);

  // Error handler - Måste vara sist
  app.use(errorHandler);

  return app;
}
