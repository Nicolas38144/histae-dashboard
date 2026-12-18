import axios, { AxiosError, type AxiosResponse } from 'axios';
import { api } from '../../src/api/client';
import { logout, sessionChecks } from '../../src/api/auth';
import { http, HttpResponse } from 'msw';
import { adminSession } from '../fixtures';
import { server } from '../mocks/server';
import { isAdminSessionLocked, unlockAdminSession, UNCERTAIN_MUTATION_EVENT } from '../../src/auth/session';

it.each([200, 401])('ignores a delayed activity response (%i) across logout and login', async status => {
  let start!: () => void;
  let finish!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const release = new Promise<void>(resolve => { finish = resolve; });
  server.use(
    http.post('http://localhost/api/admin/auth/session/activity', async ({ request }) => {
      expect(await request.text()).toBe('');
      start();
      await release;
      return HttpResponse.json(status === 200 ? adminSession : { error: { code: 'admin_session_invalid' } }, { status });
    }),
    http.post('http://localhost/api/admin/auth/logout', () => new HttpResponse(null, { status: 204 })),
  );
  const response = sessionChecks.activity(new AbortController().signal);
  await started;
  await logout();
  expect(isAdminSessionLocked()).toBe(true);
  if (status === 401) unlockAdminSession();
  finish();
  await expect(response).rejects.toMatchObject({ code: 'ERR_CANCELED' });
  expect(isAdminSessionLocked()).toBe(status === 200);
});

it('does not discard a draft as an uncertain business mutation after a failed activity request', async () => {
  const reconcile = vi.fn();
  server.use(http.post('http://localhost/api/admin/auth/session/activity', () => new HttpResponse(null, { status: 503 })));
  window.addEventListener(UNCERTAIN_MUTATION_EVENT, reconcile);
  try {
    await expect(sessionChecks.activity(new AbortController().signal)).rejects.toMatchObject({ response: { status: 503 } });
    expect(reconcile).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener(UNCERTAIN_MUTATION_EVENT, reconcile);
  }
});

it('aborts pending reads on rotation, even when the caller supplied a signal', async () => {
  const caller = new AbortController();
  const read = api.get('/admin/users', {
    signal: caller.signal,
    adapter: config => new Promise((_resolve, reject) => {
      config.signal?.addEventListener?.('abort', () => reject(new axios.CanceledError()));
    }),
  });
  unlockAdminSession();
  await expect(read).rejects.toMatchObject({ code: 'ERR_CANCELED' });
  expect(caller.signal.aborted).toBe(false);
});

it.each([200, 401])('discards late %i writes without invalidating the new session', async status => {
  let complete!: () => void;
  const write = api.patch('/admin/legal/documents', {}, {
    adapter: config => new Promise((resolve, reject) => {
      complete = () => {
        const response: AxiosResponse = {
          config, status, statusText: '', headers: {}, data: { error: { code: 'admin_session_invalid' } },
        };
        if (status === 401) reject(new AxiosError('stale', 'ERR_BAD_REQUEST', config, null, response));
        else resolve(response);
      };
    }),
  });
  unlockAdminSession();
  complete();
  await expect(write).rejects.toMatchObject({ code: 'ERR_CANCELED' });
  expect(isAdminSessionLocked()).toBe(false);
});

it('requests reconciliation once after an uncertain write, without retrying', async () => {
  const reconcile = vi.fn();
  const adapter = vi.fn(config => Promise.reject(new AxiosError('timeout', 'ECONNABORTED', config)));
  window.addEventListener(UNCERTAIN_MUTATION_EVENT, reconcile);
  try {
    await expect(api.patch('/admin/legal/documents', {}, { adapter })).rejects.toThrow('timeout');
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(adapter).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener(UNCERTAIN_MUTATION_EVENT, reconcile);
  }
});
