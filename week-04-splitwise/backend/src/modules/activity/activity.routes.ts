import { Router } from 'express';
import { pageSchema } from '../../lib/pagination';
import { authenticate } from '../../middleware/authenticate';
import { listUserActivity } from './activity.service';

export const activityRouter = Router();
activityRouter.use(authenticate);

activityRouter.get('/', async (req, res) => {
  res.json(await listUserActivity(req.userId, pageSchema.parse(req.query)));
});
