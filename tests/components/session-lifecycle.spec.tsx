import { act, renderHook } from '@testing-library/react';
import { AxiosError } from 'axios';
import * as auth from '../../src/api/auth';
import { recordActivity, isAdminSessionLocked, notifyAdminSessionExpired, unlockAdminSession } from '../../src/auth/session';
import { ADMIN_IDLE_TIMEOUT_MS, ADMIN_SESSION_CHECK_INTERVAL_MS, useAdminSession } from '../../src/auth/useAdminSession';
import { adminSession } from '../fixtures';

describe('administrator session lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    unlockAdminSession();
    vi.spyOn(auth.sessionChecks, 'activity').mockResolvedValue(adminSession);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.spyOn(auth.sessionChecks, 'passive').mockResolvedValue(adminSession);
  });
  afterEach(() => { vi.useRealTimers(); });

  async function mount() {
    const hook = renderHook(useAdminSession);
    await act(async () => {});
    expect(hook.result.current.session).toEqual(adminSession);
    return hook;
  }

  it('detects a remote revocation during periodic checks and requires a new login', async () => {
    const { result, unmount } = await mount();
    vi.mocked(auth.sessionChecks.passive).mockRejectedValueOnce(new Error('revoked'));
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_SESSION_CHECK_INTERVAL_MS));
    expect(result.current.session).toBeNull();
    expect(isAdminSessionLocked()).toBe(true);
    unmount();
    const calls = vi.mocked(auth.sessionChecks.passive).mock.calls.length;
    const remounted = renderHook(useAdminSession);
    await act(async () => {});
    expect(remounted.result.current.session).toBeNull();
    expect(auth.sessionChecks.passive).toHaveBeenCalledTimes(calls);
    remounted.unmount();
    unlockAdminSession();
    await mount();
  });

  it('conceals cached data in the background and revalidates before showing it again', async () => {
    const { result } = await mount();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.phase).not.toBe('active');
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_SESSION_CHECK_INTERVAL_MS));
    expect(auth.sessionChecks.passive).toHaveBeenCalledTimes(1);
    let resolve!: (value: typeof adminSession) => void;
    vi.mocked(auth.sessionChecks.passive).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.phase).not.toBe('active');
    await act(async () => resolve(adminSession));
    expect(result.current.session).toEqual(adminSession);
  });

  it('ignores an old successful response after invalidation', async () => {
    const { result } = await mount();
    let resolve!: (value: typeof adminSession) => void;
    vi.mocked(auth.sessionChecks.passive).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_SESSION_CHECK_INTERVAL_MS));
    await act(async () => {
      notifyAdminSessionExpired();
      resolve(adminSession);
    });
    expect(result.current.session).toBeNull();
  });

  it('locks after fifteen idle minutes even when background checks succeed', async () => {
    const { result } = await mount();
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_IDLE_TIMEOUT_MS));
    expect(result.current.session).toBeNull();
  });

  it('extends the idle deadline on real interface activity', async () => {
    const { result } = await mount();
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_IDLE_TIMEOUT_MS - 1));
    act(recordActivity);
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_IDLE_TIMEOUT_MS - 1));
    expect(result.current.session).toEqual(adminSession);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(result.current.session).toBeNull();
  });

  it('does not revive the view after browser timers were suspended past the idle deadline', async () => {
    const { result } = await mount();
    vi.setSystemTime(Date.now() + ADMIN_IDLE_TIMEOUT_MS + 1);
    act(() => window.dispatchEvent(new Event('pointerdown')));
    expect(result.current.session).toBeNull();
  });

  it('fails closed on focus if the server cannot verify the session', async () => {
    const { result } = await mount();
    vi.mocked(auth.sessionChecks.passive).mockRejectedValueOnce(new Error('offline'));
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(result.current.session).toBeNull();
  });

  it('hides the view before a page enters the back-forward cache and checks it on restoration', async () => {
    const { result } = await mount();
    act(() => window.dispatchEvent(new Event('pagehide')));
    expect(result.current.phase).not.toBe('active');
    vi.mocked(auth.sessionChecks.passive).mockRejectedValueOnce(new Error('revoked'));
    await act(async () => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    expect(result.current.session).toBeNull();
  });

  it('only reads passively while visible and never renews from a timer or focus', async () => {
    await mount();
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_SESSION_CHECK_INTERVAL_MS * 3));
    expect(auth.sessionChecks.passive).toHaveBeenCalledTimes(4);
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(auth.sessionChecks.passive).toHaveBeenCalledTimes(5);
    expect(auth.sessionChecks.activity).not.toHaveBeenCalled();
  });

  it('does not extend the local deadline for synthetic events', async () => {
    const { result } = await mount();
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_IDLE_TIMEOUT_MS - 1));
    act(() => window.dispatchEvent(new Event('keydown')));
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(result.current.phase).toBe('closed');
  });

  it('checks a missed renewal passively without locking other tabs', async () => {
    vi.mocked(auth.sessionChecks.passive).mockResolvedValueOnce({ ...adminSession, expires_at: new Date(Date.now() + 2000).toISOString() });
    const { result } = renderHook(useAdminSession);
    await act(async () => {});
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(result.current.phase).toBe('active');
    expect(auth.sessionChecks.passive).toHaveBeenCalledTimes(2);
    expect(auth.sessionChecks.activity).not.toHaveBeenCalled();
    expect(isAdminSessionLocked()).toBe(false);
  });

  it('retains a newer broadcast deadline when a passive response arrives late', async () => {
    let broadcast: ((event: MessageEvent) => void) | null = null;
    const Original = window.BroadcastChannel;
    class FixtureChannel {
      set onmessage(handler: (event: MessageEvent) => void) { broadcast = handler; }
      close() {}
      postMessage() {}
    }
    vi.stubGlobal('BroadcastChannel', FixtureChannel);
    try {
      const now = Date.now();
      const older = { ...adminSession, expires_at: new Date(now + 120_000).toISOString() };
      const newer = { ...older, expires_at: new Date(now + 300_000).toISOString() };
      vi.mocked(auth.sessionChecks.passive).mockResolvedValueOnce(older);
      const hook = renderHook(useAdminSession);
      await act(async () => {});
      let resolve!: (value: typeof adminSession) => void;
      vi.mocked(auth.sessionChecks.passive).mockReturnValueOnce(new Promise(done => { resolve = done; }));
      await act(() => vi.advanceTimersByTimeAsync(ADMIN_SESSION_CHECK_INTERVAL_MS));
      act(() => {
        if (!broadcast) throw new Error('missing broadcast handler');
        broadcast(new MessageEvent('message', { data: {
          marker: localStorage.getItem('histae.session.epoch'),
          authenticatedAt: older.authenticated_at, expiresAt: newer.expires_at,
        } }));
      });
      await act(async () => resolve(older));
      expect(hook.result.current.session?.expires_at).toBe(newer.expires_at);
      expect(isAdminSessionLocked()).toBe(false);
      hook.unmount();
    } finally {
      vi.stubGlobal('BroadcastChannel', Original);
    }
  });

  it('persists a lock across reloads when the server confirms expiry', async () => {
    vi.mocked(auth.sessionChecks.passive).mockResolvedValueOnce({ ...adminSession, expires_at: new Date(Date.now() + 2000).toISOString() });
    const { result } = renderHook(useAdminSession);
    await act(async () => {});
    vi.mocked(auth.sessionChecks.passive).mockRejectedValueOnce(new Error('revoked'));
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(result.current.phase).toBe('closed');
    expect(localStorage.getItem('histae.session.epoch')).toBe('locked');
    vi.resetModules();
    expect((await import('../../src/auth/session')).isAdminSessionLocked()).toBe(true);
  });

  it('locks on a tab replacement without overwriting the new epoch', async () => {
    const { result } = await mount();
    localStorage.setItem('histae.session.epoch', 'replacement');
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'histae.session.epoch', newValue: 'replacement' })));
    expect(result.current.phase).toBe('closed');
    expect(localStorage.getItem('histae.session.epoch')).toBe('replacement');
  });

  it('keeps data shielded during a network failure and allows a verified retry', async () => {
    const { result } = await mount();
    vi.mocked(auth.sessionChecks.passive).mockRejectedValueOnce(new AxiosError('offline'));
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(result.current.phase).toBe('offline');
    expect(document.documentElement).toHaveAttribute('data-admin-hidden');
    await act(async () => result.current.resume());
    expect(result.current.phase).toBe('active');
    expect(document.documentElement).not.toHaveAttribute('data-admin-hidden');
  });

  it('aborts pending checks and removes its timers on unmount', async () => {
    vi.mocked(auth.sessionChecks.passive).mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(useAdminSession);
    const signal = vi.mocked(auth.sessionChecks.passive).mock.calls[0][0];
    unmount();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
