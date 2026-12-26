import rateLimit from 'express-rate-limit';

const isTestEnv = process.env.NODE_ENV === 'test';
const maxLoginAttempts = parseInt(process.env.AUTH_RATE_LIMIT_MAX || '15', 10) || 15;

/**
 * Brute-force protection for authentication endpoints.
 * Skipped only in automated unit tests unless explicitly tested directly.
 */
export const authLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: maxLoginAttempts,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv,
  message: {
    message: 'Too many authentication attempts. Please try again in 15 minutes.',
  },
});

export const authRegisterLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv,
  message: {
    message: 'Too many registration attempts from this IP. Please try again later.',
  },
});

export const authPasswordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTestEnv,
  message: {
    message: 'Too many password change attempts. Please wait a few minutes.',
  },
});
