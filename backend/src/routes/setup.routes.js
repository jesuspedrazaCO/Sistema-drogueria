import { Router } from 'express';
import * as setup from '../controllers/setup.controller.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiters.js';
import { setupSchema } from '../validators/setup.validators.js';

const router = Router();

// Públicas a propósito: solo funcionan con ALLOW_SETUP=true y sin usuarios creados
router.get('/status', setup.status);
router.post('/admin', authLimiter, validate(setupSchema), setup.create);

export default router;
