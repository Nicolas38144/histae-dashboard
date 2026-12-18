import { http, HttpResponse } from 'msw';
import {
  addCredential,
  loginWithPasskey,
  logout,
  registerWithBootstrap,
  revokeCredential,
  revokeOtherSessions,
} from '../../src/api/auth';
import { adminSession, fixtureIds } from '../fixtures';
import { server } from '../mocks/server';
import { isAdminSessionLocked, notifyAdminSessionExpired } from '../../src/auth/session';

const webauthn = vi.hoisted(() => ({
  supports: vi.fn(),
  authenticate: vi.fn(),
  register: vi.fn(),
}));

vi.mock('@simplewebauthn/browser', async (importOriginal) => ({
  ...await importOriginal<typeof import('@simplewebauthn/browser')>(),
  browserSupportsWebAuthn: webauthn.supports,
  startAuthentication: webauthn.authenticate,
  startRegistration: webauthn.register,
}));

const apiUrl = 'http://localhost/api';
const options = { challenge_id: 'challenge-fixture', options: { challenge: 'Y2hhbGxlbmdl' } };
const credential = { id: 'credential-fixture', rawId: 'credential-fixture', type: 'public-key', response: {} };

describe('native WebAuthn client', () => {
  beforeEach(() => {
    webauthn.supports.mockReturnValue(true);
    webauthn.authenticate.mockResolvedValue(credential);
    webauthn.register.mockResolvedValue(credential);
  });

  it('performs passkey login without persisting a token', async () => {
    let verification: unknown;
    server.use(
      http.post(`${apiUrl}/admin/auth/login/options`, () => HttpResponse.json(options)),
      http.post(`${apiUrl}/admin/auth/login/verify`, async ({ request }) => {
        verification = await request.json();
        return HttpResponse.json(adminSession);
      }),
    );

    await expect(loginWithPasskey()).resolves.toEqual(adminSession);
    expect(verification).toEqual({ challenge_id: options.challenge_id, credential });
    expect(Object.keys(localStorage).sort()).toEqual(['histae.session.activity', 'histae.session.epoch']);
    expect(localStorage.getItem('histae.session.epoch')).toMatch(/^[a-f0-9-]{36}$/);
    expect(localStorage.getItem('histae.session.activity')).toMatch(/^\d+$/);
    expect(sessionStorage).toHaveLength(0);
  });

  it('registers bootstrap and additional credentials with the browser response', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(`${apiUrl}/admin/auth/bootstrap/options`, () => HttpResponse.json(options)),
      http.post(`${apiUrl}/admin/auth/bootstrap/verify`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(adminSession);
      }),
      http.post(`${apiUrl}/admin/auth/credentials/options`, () => HttpResponse.json(options)),
      http.post(`${apiUrl}/admin/auth/credentials/verify`, async ({ request }) => {
        bodies.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await registerWithBootstrap('bootstrap-fixture', 'Clé principale');
    await addCredential('Clé de secours');

    expect(bodies).toEqual([
      { bootstrap_token: 'bootstrap-fixture', challenge_id: options.challenge_id, credential, name: 'Clé principale' },
      { challenge_id: options.challenge_id, credential, name: 'Clé de secours' },
    ]);
    expect(Object.keys(localStorage).sort()).toEqual(['histae.session.activity', 'histae.session.epoch']);
    expect(localStorage.getItem('histae.session.epoch')).toMatch(/^[a-f0-9-]{36}$/);
    expect(localStorage.getItem('histae.session.activity')).toMatch(/^\d+$/);
    expect(sessionStorage).toHaveLength(0);
  });

  it('does not send a stale logout after another tab has replaced the session', async () => {
    const revoke = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(http.post(`${apiUrl}/admin/auth/logout`, revoke));
    localStorage.setItem('histae.session.epoch', 'other-tab');
    await logout();
    expect(revoke).not.toHaveBeenCalled();
    expect(localStorage.getItem('histae.session.epoch')).toBe('other-tab');
    expect(isAdminSessionLocked()).toBe(true);
  });

  it('revokes a credential and other sessions through explicit mutations', async () => {
    const requests: string[] = [];
    server.use(
      http.delete(`${apiUrl}/admin/auth/credentials/${fixtureIds.credential}`, () => {
        requests.push('credential');
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(`${apiUrl}/admin/auth/sessions/revoke-others`, () => {
        requests.push('sessions');
        return HttpResponse.json({ revoked_sessions: 2 });
      }),
    );

    await revokeCredential(fixtureIds.credential);
    await expect(revokeOtherSessions()).resolves.toBe(2);
    expect(requests).toEqual(['credential', 'sessions']);
  });

  it('turns an authenticator cancellation into a stable French message', async () => {
    notifyAdminSessionExpired();
    webauthn.authenticate.mockRejectedValue(new DOMException('cancelled', 'NotAllowedError'));
    server.use(http.post(`${apiUrl}/admin/auth/login/options`, () => HttpResponse.json(options)));

    await expect(loginWithPasskey()).rejects.toThrow('La demande a été annulée ou aucune passkey compatible n’est disponible.');
    expect(isAdminSessionLocked()).toBe(true);
  });

  it.each([
    ['login', () => loginWithPasskey()],
    ['bootstrap', () => registerWithBootstrap('bootstrap-fixture', 'Clé')],
    ['credentials', () => addCredential('Clé de secours')],
  ] as const)('preserves an options failure before invoking the authenticator (%s)', async (path, operation) => {
    notifyAdminSessionExpired();
    server.use(http.post(`${apiUrl}/admin/auth/${path}/options`, () => HttpResponse.json({ error: { code: 'service_unavailable' } }, { status: 503 })));

    await expect(operation()).rejects.toMatchObject({ response: { status: 503 } });
    expect(webauthn.authenticate).not.toHaveBeenCalled();
    expect(webauthn.register).not.toHaveBeenCalled();
    expect(isAdminSessionLocked()).toBe(true);
  });

  it.each([
    ['NotAllowedError', 'auth.theRequestWasCancelledOrNoCompatiblePasskeyIs'],
    ['AbortError', 'auth.theRequestWasCancelledOrNoCompatiblePasskeyIs'],
    ['SecurityError', 'auth.invalidPasskeyDomain'],
    ['UnknownError', 'auth.authenticatorFailed'],
  ])('recognizes the real SimpleWebAuthn wrapper for %s without exposing its raw message', async (name, key) => {
    const { WebAuthnError } = await import('@simplewebauthn/browser');
    webauthn.authenticate.mockRejectedValue(new WebAuthnError({
      message: 'Raw browser diagnostic must remain private',
      code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY',
      cause: new DOMException('Browser diagnostic', name),
    }));
    server.use(http.post(`${apiUrl}/admin/auth/login/options`, () => HttpResponse.json(options)));
    await expect(loginWithPasskey()).rejects.toMatchObject({ name: 'LocalizedError', key });
  });

  it('handles a wrapped duplicate key during registration', async () => {
    const { WebAuthnError } = await import('@simplewebauthn/browser');
    webauthn.register.mockRejectedValue(new WebAuthnError({
      message: 'Raw browser diagnostic', code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED',
      cause: new DOMException('', 'InvalidStateError'),
    }));
    server.use(http.post(`${apiUrl}/admin/auth/bootstrap/options`, () => HttpResponse.json(options)));
    await expect(registerWithBootstrap('bootstrap-fixture', 'Clé')).rejects.toMatchObject({ key: 'auth.passkeyAlreadyRegistered' });
  });

  it('preserves server authentication errors instead of treating them as browser cancellations', async () => {
    notifyAdminSessionExpired();
    server.use(
      http.post(`${apiUrl}/admin/auth/login/options`, () => HttpResponse.json(options)),
      http.post(`${apiUrl}/admin/auth/login/verify`, () => HttpResponse.json({ error: { code: 'webauthn_authentication_failed' } }, { status: 401 })),
    );
    await expect(loginWithPasskey()).rejects.toMatchObject({ response: { status: 401, data: { error: { code: 'webauthn_authentication_failed' } } } });
    expect(isAdminSessionLocked()).toBe(true);
  });
});
