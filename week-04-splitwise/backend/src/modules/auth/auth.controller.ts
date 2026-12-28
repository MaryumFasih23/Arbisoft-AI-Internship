import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env';
import {
  emailOnlySchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifySchema,
} from './auth.schemas';
import * as authService from './auth.service';
import { revokeSession } from './session.service';

const REFRESH_COOKIE = 'refresh_token';
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: '/api/auth',
};

function getRefreshToken(req: Request) {
  const value = (req.cookies as Record<string, unknown>)[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
}

function sendSession(res: Response, session: Awaited<ReturnType<typeof authService.login>>) {
  const { refreshToken, expiresAt, accessToken, user } = session;
  res.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOptions, expires: expiresAt });
  res.json({ accessToken, user });
}

export async function register(req: Request, res: Response) {
  await authService.register(registerSchema.parse(req.body));
  res.status(202).json({ message: 'Check your email to finish creating your account.' });
}

export async function verifyEmail(req: Request, res: Response) {
  await authService.verifyEmail(verifySchema.parse(req.body).token);
  res.sendStatus(204);
}

export function resendVerification(req: Request, res: Response) {
  authService.resendVerification(emailOnlySchema.parse(req.body).email);
  res.status(202).json({ message: 'If this account needs confirming, a new link is on its way.' });
}

export async function login(req: Request, res: Response) {
  sendSession(res, await authService.login(loginSchema.parse(req.body)));
}

export async function refresh(req: Request, res: Response) {
  sendSession(res, await authService.refresh(getRefreshToken(req)));
}

export async function logout(req: Request, res: Response) {
  const refreshToken = getRefreshToken(req);
  if (refreshToken) await revokeSession(refreshToken);
  res.clearCookie(REFRESH_COOKIE, cookieOptions).sendStatus(204);
}

export function forgotPassword(req: Request, res: Response) {
  authService.requestPasswordReset(emailOnlySchema.parse(req.body).email);
  res.status(202).json({ message: 'If this email has an account, a reset link is on its way.' });
}

export async function resetPassword(req: Request, res: Response) {
  await authService.resetPassword(resetPasswordSchema.parse(req.body));
  res.sendStatus(204);
}
