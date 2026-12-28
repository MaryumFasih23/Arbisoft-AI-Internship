import { z } from 'zod';

export const emailSchema = z
  .string('Enter your email address.')
  .trim()
  .toLowerCase()
  .max(254, 'This email address is too long.')
  .pipe(z.email('Enter a valid email address.'));

const passwordSchema = z
  .string('Enter a password.')
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Use at most 128 characters.');

export const displayNameSchema = z
  .string('Enter your name.')
  .trim()
  .min(1, 'Enter your name.')
  .max(80, 'Use at most 80 characters.');

const tokenSchema = z.string('This link is incomplete.').min(1).max(200);

export const registerSchema = z.object({
  email: emailSchema,
  displayName: displayNameSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string('Enter your password.').min(1, 'Enter your password.').max(128),
});

export const emailOnlySchema = z.object({ email: emailSchema });

export const verifySchema = z.object({ token: tokenSchema });

export const resetPasswordSchema = z.object({ token: tokenSchema, password: passwordSchema });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
