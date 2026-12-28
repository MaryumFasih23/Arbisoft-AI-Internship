import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { getForUser } from './balances.controller';

export const balancesRouter = Router();
balancesRouter.use(authenticate);

balancesRouter.get('/', getForUser);
