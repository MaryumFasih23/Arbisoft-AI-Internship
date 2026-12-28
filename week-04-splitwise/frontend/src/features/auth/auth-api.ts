import { api } from '../../lib/api';
import type { Session } from '../../lib/session';

interface Message {
  message: string;
}

const post = <T = void>(path: string, body?: object) =>
  api<T>(`/auth/${path}`, { method: 'POST', body });

export const register = (body: { displayName: string; email: string; password: string }) =>
  post<Message>('register', body);
export const verifyEmail = (token: string) => post('verify', { token });
export const resendVerification = (email: string) =>
  post<Message>('resend-verification', { email });
export const logIn = (body: { email: string; password: string }) => post<Session>('login', body);
export const logOut = () => post('logout');
export const forgotPassword = (email: string) => post<Message>('forgot-password', { email });
export const resetPassword = (body: { token: string; password: string }) =>
  post('reset-password', body);
