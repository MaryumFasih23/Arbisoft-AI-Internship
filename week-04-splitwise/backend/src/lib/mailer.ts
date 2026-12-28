import { createTransport } from 'nodemailer';
import { env } from '../config/env';

export const mailer = createTransport(env.SMTP_URL, { from: env.MAIL_FROM });

export interface Email {
  to: string;
  subject: string;
  text: string;
}

export const sendEmail = (email: Email) => mailer.sendMail(email);
