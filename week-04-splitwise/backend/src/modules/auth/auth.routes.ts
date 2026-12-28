import { Router } from 'express';
import { emailLimiters, loginLimiters, tokenLimiter } from '../../middleware/rate-limit';
import { requireOrigin } from '../../middleware/require-origin';
import * as controller from './auth.controller';

export function createAuthRouter() {
  const router = Router();
  router.use(requireOrigin);

  router.post('/register', emailLimiters(), controller.register);
  router.post('/verify', tokenLimiter(), controller.verifyEmail);
  router.post('/resend-verification', emailLimiters(), controller.resendVerification);
  router.post('/login', loginLimiters(), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.post('/forgot-password', emailLimiters(), controller.forgotPassword);
  router.post('/reset-password', tokenLimiter(), controller.resetPassword);
  return router;
}
