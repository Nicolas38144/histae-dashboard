import { LocalizedError } from '../i18n/core';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { browserSessionMarker, ownsBrowserSession, sessionGeneration, notifyAdminSessionExpired, setAdminLogoutStatus, unlockAdminSession } from '../auth/session';
import { api } from './client';
import type { AdminAuthEvent, AdminCredential, AdminSession, AdminSessionSummary, CursorResponse } from './types';

type AuthenticationOptions = {
  challenge_id: string;
  options: PublicKeyCredentialRequestOptionsJSON;
};

type RegistrationOptions = {
  challenge_id: string;
  options: PublicKeyCredentialCreationOptionsJSON;
};

export function supportsWebAuthn(): boolean {
  return browserSupportsWebAuthn();
}

// Serialize operations which can change the HttpOnly cookie, including across tabs.
let cookieQueue = Promise.resolve();
function withCookieLock<T>(operation: () => Promise<T>): Promise<T> {
  const generation = sessionGeneration();
  const marker = browserSessionMarker();
  const run = async () => {
    assertGeneration(generation);
    if (marker !== browserSessionMarker()) throw new LocalizedError('errors.yourAdministratorSessionHasExpiredSignInAgain');
    return operation();
  };
  if (navigator.locks) return navigator.locks.request('histae-admin-cookie', run);
  const next = cookieQueue.then(run);
  cookieQueue = next.then(() => {}, () => {});
  return next;
}

function assertGeneration(generation: number) {
  if (generation !== sessionGeneration()) throw new LocalizedError('errors.yourAdministratorSessionHasExpiredSignInAgain');
}

export function loginWithPasskey() {
  return withCookieLock(login);
}

async function login(): Promise<AdminSession> {
  const generation = sessionGeneration();
  const { data } = await api.post<AuthenticationOptions>('/admin/auth/login/options');
  const credential = await withFriendlyWebAuthnErrors(() => startAuthentication({ optionsJSON: data.options }));
  assertGeneration(generation);
  const session = (await api.post<AdminSession>('/admin/auth/login/verify', {
    challenge_id: data.challenge_id,
    credential,
  })).data;
  assertGeneration(generation);
  unlockAdminSession();
  return session;
}

export function registerWithBootstrap(token: string, name: string) {
  return withCookieLock(() => bootstrap(token, name));
}

async function bootstrap(token: string, name: string): Promise<AdminSession> {
  const generation = sessionGeneration();
  const { data } = await api.post<RegistrationOptions>('/admin/auth/bootstrap/options', {
    bootstrap_token: token,
  });
  const credential = await withFriendlyWebAuthnErrors(() => startRegistration({ optionsJSON: data.options }));
  assertGeneration(generation);
  const session = (await api.post<AdminSession>('/admin/auth/bootstrap/verify', {
    bootstrap_token: token,
    challenge_id: data.challenge_id,
    credential,
    name,
  })).data;
  assertGeneration(generation);
  unlockAdminSession();
  return session;
}

export async function addCredential(name: string): Promise<void> {
  const generation = sessionGeneration();
  const { data } = await api.post<RegistrationOptions>('/admin/auth/credentials/options');
  const credential = await withFriendlyWebAuthnErrors(() => startRegistration({ optionsJSON: data.options }));
  assertGeneration(generation);
  await api.post('/admin/auth/credentials/verify', {
    challenge_id: data.challenge_id,
    credential,
    name,
  });
}

// The current GET updates last_seen_at. Never use it as a heartbeat.
export type SessionReader = (signal: AbortSignal) => Promise<AdminSession>;
export const sessionChecks: { passive?: SessionReader } = {};

export async function getAdminSession(signal?: AbortSignal): Promise<AdminSession> {
  return (await api.get<AdminSession>('/admin/auth/session', { signal })).data;
}

export async function getAdminCredentials(): Promise<AdminCredential[]> {
  return (await api.get<AdminCredential[]>('/admin/auth/credentials')).data;
}

export async function renameCredential(id: string, name: string): Promise<void> {
  await api.patch(`/admin/auth/credentials/${id}`, { name: name.trim() });
}

export async function revokeCredential(id: string): Promise<void> {
  await api.delete(`/admin/auth/credentials/${id}`);
}

export async function getAdminSessions(): Promise<AdminSessionSummary[]> {
  return (await api.get<AdminSessionSummary[]>('/admin/auth/sessions')).data;
}

export async function revokeAdminSession(id: string): Promise<void> {
  await api.delete(`/admin/auth/sessions/${id}`);
}

export async function getAdminAuthEvents(cursor?: string, signal?: AbortSignal): Promise<CursorResponse<AdminAuthEvent, 'events'>> {
  return (await api.get<CursorResponse<AdminAuthEvent, 'events'>>('/admin/auth/events', {
    params: { limit: 50, cursor }, signal,
  })).data;
}

export async function revokeOtherSessions(): Promise<number> {
  return (await api.post<{ revoked_sessions: number }>('/admin/auth/sessions/revoke-others')).data.revoked_sessions;
}

export async function logout(): Promise<void> {
  if (!ownsBrowserSession()) {
    notifyAdminSessionExpired(true);
    setAdminLogoutStatus('idle');
    return;
  }
  setAdminLogoutStatus('pending');
  notifyAdminSessionExpired();
  const generation = sessionGeneration();
  try {
    await withCookieLock(() => api.post('/admin/auth/logout'));
    if (generation === sessionGeneration()) setAdminLogoutStatus('idle');
  } catch (reason) {
    if (generation === sessionGeneration()) setAdminLogoutStatus('failed');
    throw reason;
  }
}

async function withFriendlyWebAuthnErrors<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw friendlyWebAuthnError(error);
  }
}

function friendlyWebAuthnError(error: unknown): unknown {
  // SimpleWebAuthn wraps DOMExceptions in WebAuthnError (an Error), preserving their name.
  if (error instanceof Error || error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'AbortError') {
      return new LocalizedError('auth.theRequestWasCancelledOrNoCompatiblePasskeyIs');
    }
    if (error.name === 'SecurityError') return new LocalizedError('auth.invalidPasskeyDomain');
    if (error.name === 'InvalidStateError') return new LocalizedError('auth.passkeyAlreadyRegistered');
    if (error.name === 'UnknownError') return new LocalizedError('auth.authenticatorFailed');
  }
  return error;
}
