import { Router } from 'express';
import rateLimit from 'express-rate-limit';

import { requireAuth } from '../../middleware/auth.middleware.js';
import {
  estimateMonthlyController,
  listMunicipalitiesController,
} from './tax-estimate.controller.js';

const router: Router = Router();

const estimateRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'För många beräkningar. Försök igen senare!',
  },
});

router.use(requireAuth);
router.get('/municipalities', listMunicipalitiesController);
router.post('/estimate-monthly', estimateRateLimit, estimateMonthlyController);

export default router;
