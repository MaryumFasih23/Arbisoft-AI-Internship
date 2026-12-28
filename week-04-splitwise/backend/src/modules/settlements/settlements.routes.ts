import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { remove } from './settlements.controller';

export const settlementsRouter = Router();
settlementsRouter.use(authenticate);

settlementsRouter.delete('/:settlementId', remove);
