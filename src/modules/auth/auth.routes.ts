import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../../middleware/auth.middleware.js';
import {
  deleteAccountController,
  exportMyDataController,
  forgotPasswordController,
  getCurrentUserController,
  grantHealthConsentController,
  loginController,
  logoutController,
  registerController,
  resetPasswordController,
  revokeHealthConsentController,
  unsubscribeMarketingEmailsController,
  updateMarketingEmailsController,
} from './auth.controller.js';

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'För många auth-försök. Försök igen senare',
  },
});

const router: Router = Router();

router.post('/register', authRateLimit, registerController);
router.post('/login', authRateLimit, loginController);
router.post('/logout', logoutController);
router.post('/forgot-password', authRateLimit, forgotPasswordController);
router.post('/reset-password', authRateLimit, resetPasswordController);
router.get('/me', requireAuth, getCurrentUserController);
router.post('/me/export', requireAuth, authRateLimit, exportMyDataController);
router.delete('/me', requireAuth, authRateLimit, deleteAccountController);
router.post('/me/health-consent', requireAuth, grantHealthConsentController);
router.delete('/me/health-consent', requireAuth, authRateLimit, revokeHealthConsentController);
router.patch('/me/marketing-emails', requireAuth, updateMarketingEmailsController);
router.post('/marketing-emails/unsubscribe', authRateLimit, unsubscribeMarketingEmailsController);

export default router;
