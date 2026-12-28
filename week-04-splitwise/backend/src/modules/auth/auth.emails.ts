import { env } from '../../config/env';
import { sendEmail } from '../../lib/mailer';

// Tokens follow a "#" because browsers do not send that part of the address to servers.
const link = (path: string, token: string) => `${env.APP_URL}${path}#token=${token}`;

export const sendVerificationEmail = (to: string, token: string) =>
  sendEmail({
    to,
    subject: 'Confirm your email address',
    text: `Welcome to Shared Expenses.

Confirm your email address to finish creating your account:
${link('/verify-email', token)}

This link works once and expires in 24 hours. If you did not create an account, ignore this email.`,
  });

export const sendPasswordResetEmail = (to: string, token: string) =>
  sendEmail({
    to,
    subject: 'Reset your password',
    text: `Choose a new password for your Shared Expenses account:
${link('/reset-password', token)}

This link works once and expires in 30 minutes. If you did not ask for it, ignore this email.`,
  });

export const sendAccountExistsEmail = (to: string) =>
  sendEmail({
    to,
    subject: 'You already have an account',
    text: `Someone tried to register with this email address, but you already have an account.

Log in: ${env.APP_URL}/login
Forgot your password? ${env.APP_URL}/forgot-password

If this was not you, no action is needed.`,
  });
