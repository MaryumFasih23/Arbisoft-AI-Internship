import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate';
import { displayNameSchema } from '../auth/auth.schemas';
import { getProfile, updateProfile } from './users.service';

const updateProfileSchema = z.object({ displayName: displayNameSchema });

export const usersRouter = Router();
usersRouter.use(authenticate);

usersRouter.get('/', async (req, res) => {
  res.json(await getProfile(req.userId));
});

usersRouter.patch('/', async (req, res) => {
  res.json(await updateProfile(req.userId, updateProfileSchema.parse(req.body)));
});
