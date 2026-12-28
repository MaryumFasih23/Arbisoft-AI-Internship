import request from 'supertest';
import { createApp } from '../src/app';
import { finishBackgroundTasks } from '../src/lib/background';
import { mailer, type Email } from '../src/lib/mailer';
import { createSession } from '../src/modules/auth/session.service';

export const PASSWORD = 'correct horse battery';

const origin = 'http://localhost:5173';

// Collects emails instead of sending them.
export function captureEmails() {
  const emails: Email[] = [];
  jest.spyOn(mailer, 'sendMail').mockImplementation((email) => {
    emails.push(email as Email);
    return undefined;
  });

  return async (to: string) => {
    await finishBackgroundTasks();
    return emails.filter((email) => email.to === to);
  };
}

export function tokenFrom(email: Email | undefined) {
  const token = /#token=([\w-]+)/.exec(email?.text ?? '')?.[1];
  if (!token) throw new Error('The email has no token.');
  return token;
}

export function createClient(app = createApp()) {
  return {
    app,
    auth: (path: string, body: object = {}, cookie = '') =>
      request(app).post(`/api/auth/${path}`).set('Origin', origin).set('Cookie', cookie).send(body),
  };
}

export function cookieFrom(response: request.Response) {
  const cookies = response.get('Set-Cookie') ?? [];
  return cookies.find((cookie) => cookie.startsWith('refresh_token='))?.split(';')[0] ?? '';
}

type Method = 'get' | 'post' | 'patch' | 'delete';

export type Client = Awaited<ReturnType<typeof actAs>>;

// Sends requests as the given user.
export async function actAs(app: ReturnType<typeof createApp>, userId: string) {
  const { accessToken } = await createSession(userId);
  return (method: Method, path: string, body?: object, headers: Record<string, string> = {}) =>
    request(app)
      [method](`/api${path}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .set(headers)
      .send(body);
}
