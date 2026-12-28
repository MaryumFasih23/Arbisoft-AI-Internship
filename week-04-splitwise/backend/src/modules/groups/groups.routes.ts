import { Router, type RequestHandler } from 'express';
import { authenticate } from '../../middleware/authenticate';
import * as balances from '../balances/balances.controller';
import * as expenses from '../expenses/expenses.controller';
import * as invitations from '../invitations/invitations.controller';
import * as controller from './groups.controller';

export function createGroupsRouter(inviteLimiter: RequestHandler) {
  const router = Router();
  router.use(authenticate);

  router.route('/').get(controller.list).post(controller.create);
  router.route('/:groupId').get(controller.get).patch(controller.rename);
  router.post('/:groupId/archive', controller.archive);
  router.post('/:groupId/transfer-owner', controller.transferOwner);
  router.get('/:groupId/members', controller.listMembers);
  router.delete('/:groupId/members/:memberId', controller.removeMember);
  router.route('/:groupId/expenses').get(expenses.list).post(expenses.create);
  router.get('/:groupId/balances', balances.getForGroup);
  router.get('/:groupId/activity', controller.listActivity);
  router.get('/:groupId/invites', invitations.list);
  router.post('/:groupId/invites', inviteLimiter, invitations.send);
  return router;
}
