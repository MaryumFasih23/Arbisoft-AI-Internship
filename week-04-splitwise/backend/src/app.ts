import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { apiLimiter, inviteLimiter } from './middleware/rate-limit';
import { requestLogger } from './middleware/request-logger';
import { serveFrontend } from './middleware/serve-frontend';
import { activityRouter } from './modules/activity/activity.routes';
import { createAuthRouter } from './modules/auth/auth.routes';
import { balancesRouter } from './modules/balances/balances.routes';
import { expensesRouter } from './modules/expenses/expenses.routes';
import { createGroupsRouter } from './modules/groups/groups.routes';
import { healthRouter } from './modules/health/health.routes';
import { createInvitationsRouter } from './modules/invitations/invitations.routes';
import { settlementsRouter } from './modules/settlements/settlements.routes';
import { usersRouter } from './modules/users/users.routes';

export function createApp() {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestLogger);
  app.use(
    helmet({
      // Browsers must not switch to HTTPS where it is not available.
      contentSecurityPolicy: env.COOKIE_SECURE || {
        directives: { upgradeInsecureRequests: null },
      },
    }),
  );
  app.use(cors({ origin: env.APP_URL, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.use('/api/health', healthRouter);
  app.use('/api', apiLimiter());
  app.use('/api/auth', createAuthRouter());
  app.use('/api/me', usersRouter);

  // Shared, because sending and resending count towards the same limit.
  const limitInvites = inviteLimiter();
  app.use('/api/groups', createGroupsRouter(limitInvites));
  app.use('/api/invites', createInvitationsRouter(limitInvites));
  app.use('/api/expenses', expensesRouter);
  app.use('/api/settlements', settlementsRouter);
  app.use('/api/balances', balancesRouter);
  app.use('/api/activity', activityRouter);

  if (env.STATIC_DIR) app.use(serveFrontend(env.STATIC_DIR));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
