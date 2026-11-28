import type { Response } from 'express';
import { SESSION_COOKIE, SESSION_IDLE_MS } from './auth.types.js';

export function setSessionCookie(response: Response, token: string, publicBaseUrl: string): void {
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: publicBaseUrl.startsWith('https://'),
    path: '/',
    maxAge: SESSION_IDLE_MS,
  });
}
