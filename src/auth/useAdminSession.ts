import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { sessionChecks } from '../api/auth';
import type { AdminSession } from '../api/types';
import { clearUserNames } from '../utils/userNames';
import { STALE_DRAFT_EVENT } from './drafts';
import {
  ADMIN_SESSION_EXPIRED_EVENT, browserSessionMarker, clearLegacySessions, notifyAdminSessionExpired,
  onHumanActivity, recordActivity, remainingSessionTime, restoreLocalDeadline, rotateGeneration,
  sessionGeneration, setServerDeadline, syncSession, UNCERTAIN_MUTATION_EVENT,
} from './session';

export { ADMIN_IDLE_TIMEOUT_MS } from './session';
export const ADMIN_SESSION_CHECK_INTERVAL_MS = 60_000;
type Phase = 'checking' | 'active' | 'suspended' | 'offline' | 'closed';
type Warning = 'session.stale' | 'session.uncertain';

function sameOwner(a: AdminSession, b: AdminSession) {
  return a.user_id === b.user_id && a.authenticated_at === b.authenticated_at && a.role === b.role;
}

export function useAdminSession() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [phase, setPhase] = useState<Phase>('checking');
  const [checks] = useState(() => new Set<() => Promise<boolean>>());
  const [revision, reset] = useState(0);
  const [warning, setWarning] = useState<Warning>();
  const resume = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-admin-hidden', phase !== 'active' && phase !== 'closed');
    return () => { document.documentElement.removeAttribute('data-admin-hidden'); };
  }, [phase]);

  useEffect(() => {
    let owner: AdminSession | null = null;
    let active = true;
    let closed = false;
    let suspended = false;
    let retryOffline = false;
    let pending: AbortController | undefined;
    let inputDuringCheck = false;
    let deadline: number;
    let lastInput = 0;
    clearLegacySessions();
    clearUserNames();

    const cancel = () => {
      inputDuringCheck = false;
      pending?.abort();
      pending = undefined;
    };
    const close = () => {
      closed = true;
      cancel();
      window.clearTimeout(deadline);
      checks.clear();
      clearUserNames();
      setSession(null);
      setPhase('closed');
    };
    const valid = () => active && !closed && syncSession(true);
    const schedule = () => {
      window.clearTimeout(deadline);
      if (!valid()) return;
      const remaining = remainingSessionTime();
      if (remaining > 0) {
        deadline = window.setTimeout(schedule, remaining);
      } else {
        conceal();
        void verify();
      }
    };
    // A background tab must not lock every tab at the old, pre-renewal deadline.
    // Only share confirmed deadlines in memory. A message never unlocks the UI.
    const channel = window.BroadcastChannel ? new BroadcastChannel('histae-admin-renewal') : null;
    if (channel) channel.onmessage = ({ data }) => {
      if (!owner || !valid() || data?.marker !== browserSessionMarker()
        || data.authenticatedAt !== owner.authenticated_at || typeof data.expiresAt !== 'string'
        || !(Date.parse(data.expiresAt) > Date.parse(owner.expires_at))) return;
      owner = { ...owner, expires_at: data.expiresAt };
      setServerDeadline(owner.expires_at);
      schedule();
    };
    const discard = (message?: Warning) => {
      checks.clear();
      clearUserNames();
      reset(n => n + 1);
      setWarning(message);
    };
    const uncertain = () => {
      if (suspended) setSession(null);
      discard('session.uncertain');
    };
    const stale = () => discard('session.stale');
    const conceal = (phase: Phase = 'suspended') => {
      if (closed) return;
      // Runs synchronously, including for portals, before a bfcache snapshot.
      document.documentElement.setAttribute('data-admin-hidden', '');
      suspended = true;
      retryOffline = phase === 'offline';
      clearUserNames();
      cancel();
      if (!checks.size) setSession(null);
      setPhase(phase);
    };
    const canRenew = () => active && !closed && !suspended && !!owner && !pending;
    const renew = () => onHumanActivity(() => void verify('activity'), canRenew);
    const verify = async (kind: keyof typeof sessionChecks = 'passive') => {
      if (!valid() || pending || document.visibilityState !== 'visible') return;
      const controller = new AbortController();
      pending = controller;
      const generation = sessionGeneration();
      const current = () => !controller.signal.aborted && generation === sessionGeneration() && valid();
      if (suspended) setPhase('checking');
      try {
        const before = owner;
        let value = await sessionChecks[kind](controller.signal);
        if (!current()) return;
        if (typeof value?.user_id !== 'string' || !value.user_id || !['admin', 'superadmin'].includes(value.role)
          || typeof value.authenticated_at !== 'string' || !Number.isFinite(Date.parse(value.authenticated_at))
          || typeof value.expires_at !== 'string') {
          notifyAdminSessionExpired();
          return;
        }
        // A renewal received during this read supersedes its older snapshot.
        if (kind === 'passive' && owner && before !== owner && sameOwner(owner, value)
          && Date.parse(owner.expires_at) > Date.parse(value.expires_at)) {
          value = { ...value, expires_at: owner.expires_at };
        }
        if (!(Date.parse(value.expires_at) > Date.now())) {
          // A delayed success cannot prove revocation in another tab.
          notifyAdminSessionExpired(true);
          return;
        }
        setServerDeadline(value.expires_at);
        if (!valid()) return;
        schedule();
        if (owner && !sameOwner(owner, value)) {
          inputDuringCheck = false;
          rotateGeneration();
          discard();
        } else if (suspended && checks.size) {
          const results = await Promise.all([...checks].map(check => check()));
          if (!current() || !syncSession()) return;
          if (!results.every(Boolean)) discard('session.stale');
        }
        if (kind === 'activity' && owner && sameOwner(owner, value)) {
          channel?.postMessage({
            marker: browserSessionMarker(), authenticatedAt: value.authenticated_at, expiresAt: value.expires_at,
          });
        }
        owner = value;
        suspended = false;
        retryOffline = false;
        setSession(value);
        setPhase('active');
      } catch (reason) {
        if (!current()) return;
        if (isAxiosError(reason) && (!reason.response || reason.response.status >= 500 || reason.response.status === 429)) {
          conceal('offline');
        } else notifyAdminSessionExpired();
      } finally {
        if (pending === controller) {
          pending = undefined;
          if (inputDuringCheck && kind === 'passive' && current()) renew();
          inputDuringCheck = false;
        }
      }
    };
    const activity = (event: Event) => {
      if (!valid() || !syncSession() || !event.isTrusted || document.visibilityState !== 'visible' || suspended || !owner) return;
      if (Date.now() - lastInput < 1000) return;
      lastInput = Date.now();
      recordActivity();
      if (pending) inputDuringCheck = true;
      else renew();
    };
    resume.current = () => {
      if (suspended) void verify();
    };
    const hide = () => conceal();
    const offline = () => conceal('offline');
    const foreground = () => {
      if (!valid()) return;
      if (!suspended) conceal();
      void verify();
    };
    const visibility = () => document.visibilityState === 'hidden' ? hide() : foreground();
    const restored = (event: PageTransitionEvent) => { if (event.persisted) foreground(); };
    const inputs = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, close);
    window.addEventListener(UNCERTAIN_MUTATION_EVENT, uncertain);
    window.addEventListener(STALE_DRAFT_EVENT, stale);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', foreground);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restored);
    window.addEventListener('offline', offline);
    window.addEventListener('online', foreground);
    inputs.forEach(name => window.addEventListener(name, activity, { passive: true, capture: true }));
    if (!restoreLocalDeadline()) close();
    else {
      schedule();
      if (document.visibilityState === 'hidden') hide();
      else void verify();
    }
    const interval = window.setInterval(() => {
      if (!suspended || (retryOffline && navigator.onLine)) void verify();
    }, ADMIN_SESSION_CHECK_INTERVAL_MS);

    return () => {
      active = false;
      channel?.close();
      cancel();
      window.clearTimeout(deadline);
      window.clearInterval(interval);
      clearUserNames();
      window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, close);
      window.removeEventListener(UNCERTAIN_MUTATION_EVENT, uncertain);
      window.removeEventListener(STALE_DRAFT_EVENT, stale);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', foreground);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restored);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', foreground);
      inputs.forEach(name => window.removeEventListener(name, activity, true));
    };
  }, [checks]);

  return { session, phase, resume: () => resume.current(), checks, revision, warning, dismiss: () => setWarning(undefined) };
}
