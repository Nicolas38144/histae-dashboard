import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import { isAxiosError } from 'axios';
import { LocalizedError } from '../i18n/core';
import { sessionGeneration, syncSession } from './session';

type Check = () => Promise<boolean>;
export const DraftChecks = createContext<Set<Check> | null>(null);
export const STALE_DRAFT_EVENT = 'histae:stale-draft';

async function validateResource(check: Check) {
  try { return await check(); }
  catch (error) {
    if (isAxiosError(error) && [403, 404, 409, 410].includes(error.response?.status ?? 0)) return false;
    throw error;
  }
}

// Only an open, explicitly registered editor can survive a suspension.
// Its original resource must still match on resume and at submission.
export function useDraftGuard(active: boolean, check: Check, { alwaysCheck = false } = {}) {
  const checks = useContext(DraftChecks);
  const resumed = useRef(false);
  const owner = useRef(sessionGeneration());
  useLayoutEffect(() => {
    if (!active) {
      resumed.current = false;
      return;
    }
    const validate = () => {
      resumed.current = true;
      return validateResource(check);
    };
    checks?.add(validate);
    return () => { checks?.delete(validate); };
  }, [active, check, checks]);

  const assertActive = () => {
    if (owner.current !== sessionGeneration() || !syncSession() || document.documentElement.hasAttribute('data-admin-hidden')) {
      throw new LocalizedError('errors.yourAdministratorSessionHasExpiredSignInAgain');
    }
  };
  return async () => {
    assertActive();
    if (!alwaysCheck && !resumed.current) return;
    const valid = await validateResource(check);
    assertActive();
    if (!valid) {
      window.dispatchEvent(new Event(STALE_DRAFT_EVENT));
      throw new LocalizedError('errors.thisContentHasChangedReloadItBeforeMakingA');
    }
  };
}

// A moved or missing item is never treated as unchanged. Bound work for long lists.
export async function unchangedInQueue<T extends { id: string }>(
  snapshot: T, load: (cursor?: string) => Promise<{ items: T[]; next_cursor: string | null }>,
) {
  const generation = sessionGeneration();
  let cursor: string | undefined;
  for (let count = 0; count < 10; count++) {
    const page = await load(cursor);
    if (generation !== sessionGeneration()) return false;
    const item = page.items.find(row => row.id === snapshot.id);
    if (item) return JSON.stringify(item) === JSON.stringify(snapshot);
    if (!page.next_cursor || page.next_cursor === cursor) break;
    cursor = page.next_cursor;
  }
  return false;
}
