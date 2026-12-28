import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { forbidden } from '../lib/errors';

// Blocks other sites from using the session cookie. Browsers always send Origin with a POST.
export const requireOrigin: RequestHandler = (req, _res, next) => {
  if (req.headers.origin !== env.APP_URL) throw forbidden('This request came from another site.');
  next();
};
