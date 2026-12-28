import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import * as controller from './expenses.controller';

export const expensesRouter = Router();
expensesRouter.use(authenticate);

expensesRouter
  .route('/:expenseId')
  .get(controller.get)
  .patch(controller.update)
  .delete(controller.remove);
