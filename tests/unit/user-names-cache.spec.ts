import { unlockAdminSession } from '../../src/auth/session';
import { clearUserNames, resolveUserName } from '../../src/utils/userNames';

const lookup = vi.hoisted(() => vi.fn());
vi.mock('../../src/api/admin', () => ({ getUserNames: lookup }));

async function resolve(id: string) {
  const result = resolveUserName(id);
  await vi.runAllTimersAsync();
  return result;
}

describe('session-only name cache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearUserNames();
    lookup.mockReset().mockImplementation(async (ids: string[]) => ids.map((user_id) => ({ user_id, firstname: 'Alice' })));
  });
  afterEach(async () => {
    clearUserNames();
    await vi.runAllTimersAsync();
    vi.useRealTimers();
  });

  it('shares pending lookups and reuses names for five minutes', async () => {
    const first = resolveUserName('USER-A');
    expect(resolveUserName('user-a')).toBe(first);
    await vi.runAllTimersAsync();
    await expect(first).resolves.toEqual({ status: 'found', firstname: 'Alice' });
    await expect(resolveUserName('user-a')).resolves.toEqual({ status: 'found', firstname: 'Alice' });
    expect(lookup).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * 60_000);
    lookup.mockResolvedValue([{ user_id: 'user-a', firstname: 'Updated' }]);
    expect(await resolve('user-a')).toEqual({ status: 'found', firstname: 'Updated' });
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it('distinguishes absent accounts, empty names and retryable lookup failures', async () => {
    lookup.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValueOnce([{ user_id: 'missing', firstname: null }]);
    expect(await resolve('missing')).toEqual({ status: 'missing' });
    await expect(resolveUserName('missing')).resolves.toEqual({ status: 'missing' });
    expect(lookup).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(await resolve('missing')).toEqual({ status: 'unresolved' });
    expect(await resolve('missing')).toEqual({ status: 'found', firstname: null });
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it('isolates cached names across administrator generations', async () => {
    expect(await resolve('user-a')).toEqual({ status: 'found', firstname: 'Alice' });
    unlockAdminSession();
    lookup.mockResolvedValueOnce([{ user_id: 'user-a', firstname: 'Bob' }]);
    expect(await resolve('user-a')).toEqual({ status: 'found', firstname: 'Bob' });
  });

  it('caps the cache at one thousand names and evicts the least recently used entry', async () => {
    const initial = Array.from({ length: 1_000 }, (_, index) => resolveUserName(`user-${index}`));
    await vi.runAllTimersAsync();
    await Promise.all(initial);
    expect(lookup.mock.calls.every(([ids]) => ids.length <= 100)).toBe(true);
    await resolveUserName('user-0');
    await resolve('extra');
    lookup.mockClear();
    await resolveUserName('user-0');
    expect(lookup).not.toHaveBeenCalled();
    await resolve('user-1');
    expect(lookup).toHaveBeenCalledExactlyOnceWith(['user-1']);
  });

  it('discards late responses after session cache invalidation', async () => {
    let complete!: (users: Array<{ user_id: string; firstname: string }>) => void;
    lookup.mockReturnValueOnce(new Promise((done) => { complete = done; }));
    const pending = resolveUserName('user-a');
    await vi.runAllTimersAsync();
    clearUserNames();
    await expect(pending).resolves.toEqual({ status: 'unresolved' });
    complete([{ user_id: 'user-a', firstname: 'Private old name' }]);
    await vi.runAllTimersAsync();
    expect(await resolve('user-a')).toEqual({ status: 'found', firstname: 'Alice' });
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});
