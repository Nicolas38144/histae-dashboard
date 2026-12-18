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
    auth.sessionChecks.passive = vi.fn().mockResolvedValue(adminSession);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.spyOn(auth, 'getAdminSession').mockResolvedValue(adminSession);
  });
  afterEach(() => { delete auth.sessionChecks.passive; vi.useRealTimers(); });

  async function mount() {
    const hook = renderHook(useAdminSession);
    await act(async () => {});
    expect(hook.result.current.session).toEqual(adminSession);
    return hook;
  }

  it('detects a remote revocation during periodic checks and requires a new login', async () => {
    const { result, unmount } = await mount();
    vi.mocked(auth.sessionChecks.passive!).mockRejectedValueOnce(new Error('revoked'));
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_SESSION_CHECK_INTERVAL_MS));
    expect(result.current.session).toBeNull();
    expect(isAdminSessionLocked()).toBe(true);
    unmount();
    const calls = vi.mocked(auth.getAdminSession).mock.calls.length;
    const remounted = renderHook(useAdminSession);
    await act(async () => {});
    expect(remounted.result.current.session).toBeNull();
    expect(auth.getAdminSession).toHaveBeenCalledTimes(calls);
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
    expect(auth.getAdminSession).toHaveBeenCalledTimes(1);
    let resolve!: (value: typeof adminSession) => void;
    vi.mocked(auth.sessionChecks.passive!).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(result.current.phase).not.toBe('active');
    await act(async () => resolve(adminSession));
    expect(result.current.session).toEqual(adminSession);
  });

  it('ignores an old successful response after invalidation', async () => {
    const { result } = await mount();
    let resolve!: (value: typeof adminSession) => void;
    vi.mocked(auth.sessionChecks.passive!).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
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
    vi.mocked(auth.sessionChecks.passive!).mockRejectedValueOnce(new Error('offline'));
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(result.current.session).toBeNull();
  });

  it('hides the view before a page enters the back-forward cache and checks it on restoration', async () => {
    const { result } = await mount();
    act(() => window.dispatchEvent(new Event('pagehide')));
    expect(result.current.phase).not.toBe('active');
    vi.mocked(auth.sessionChecks.passive!).mockRejectedValueOnce(new Error('revoked'));
    await act(async () => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    expect(result.current.session).toBeNull();
  });

  it('does not renew the server session when passive reads are unavailable', async () => {
    delete auth.sessionChecks.passive;
    const { result } = await mount();
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_SESSION_CHECK_INTERVAL_MS * 3));
    act(() => window.dispatchEvent(new Event('focus')));
    expect(auth.getAdminSession).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe('suspended');
    await act(async () => result.current.resume());
    expect(result.current.phase).toBe('active');
  });

  it('does not extend the local deadline for synthetic events', async () => {
    const { result } = await mount();
    await act(() => vi.advanceTimersByTimeAsync(ADMIN_IDLE_TIMEOUT_MS - 1));
    act(() => window.dispatchEvent(new Event('keydown')));
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(result.current.phase).toBe('closed');
  });

  it('respects the shorter server deadline and persists the lock across reloads', async () => {
    vi.mocked(auth.getAdminSession).mockResolvedValueOnce({ ...adminSession, expires_at: new Date(Date.now() + 2000).toISOString() });
    const { result } = renderHook(useAdminSession);
    await act(async () => {});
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
    vi.mocked(auth.sessionChecks.passive!).mockRejectedValueOnce(new AxiosError('offline'));
    await act(async () => window.dispatchEvent(new Event('focus')));
    expect(result.current.phase).toBe('offline');
    expect(document.documentElement).toHaveAttribute('data-admin-hidden');
    await act(async () => result.current.resume());
    expect(result.current.phase).toBe('active');
    expect(document.documentElement).not.toHaveAttribute('data-admin-hidden');
  });

  it('aborts pending checks and removes its timers on unmount', async () => {
    vi.mocked(auth.getAdminSession).mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(useAdminSession);
    const signal = vi.mocked(auth.getAdminSession).mock.calls[0][0];
    unmount();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
