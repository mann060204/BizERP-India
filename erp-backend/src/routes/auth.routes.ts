import { Router } from 'express';
import { register, login, getMe, changePassword } from '../controllers/auth.controller';
import { protect } from '../middlewares/auth.middleware';
import { authLoginLimiter, authPasswordChangeLimiter, authRegisterLimiter } from '../middlewares/rateLimit.middleware';

const router = Router();

router.post('/register', authRegisterLimiter, register);
router.post('/login', authLoginLimiter, login);
router.get('/me', protect, getMe);
router.put('/change-password', protect, authPasswordChangeLimiter, changePassword);

export default router;
