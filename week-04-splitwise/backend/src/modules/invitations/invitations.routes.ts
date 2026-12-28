import { Router, type RequestHandler } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { tokenLimiter } from '../../middleware/rate-limit';
import * as controller from './invitations.controller';

export function createInvitationsRouter(inviteLimiter: RequestHandler) {
  const router = Router();
  const limitTokens = tokenLimiter();

  // Public, so invited people can see the group before they log in or register.
  router.get('/:token', limitTokens, controller.preview);
  router.post('/:token/accept', limitTokens, authenticate, controller.accept);
  router.post('/:token/decline', limitTokens, authenticate, controller.decline);

  router.post('/:invitationId/resend', authenticate, inviteLimiter, controller.resend);
  router.delete('/:invitationId', authenticate, controller.revoke);
  return router;
}
