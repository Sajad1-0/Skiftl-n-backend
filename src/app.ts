import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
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
import taxEstimateRoutes from './modules/tax-estimate/tax-estimate.routes.js';
import { getAllowedOrigins } from './lib/cors-origin.js';
import { requireAllowedOriginMutations } from './middleware/csrf.middleware.js';

export function createApp(): Express {
  const app = express();
  const allowedOrigins = getAllowedOrigins();

  // Railway/reverse proxy — korrekt req.ip för rate limits
  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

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

  app.use(cookieParser());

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
      // Krävs för cross-origin httpOnly-cookies (credentials: 'include' i frontend)
      credentials: true,
    }),
  );

  app.use(requireAllowedOriginMutations);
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
  app.use('/tax', taxEstimateRoutes);

  // Error handler - Måste vara sist
  app.use(errorHandler);

  return app;
}
