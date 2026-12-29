export const ADMIN_SESSION_EXPIRED_EVENT = 'histae:session-expired';
export const ADMIN_SESSION_CHANGED_EVENT = 'histae:session-changed';
export const UNCERTAIN_MUTATION_EVENT = 'histae:mutation-uncertain';
export const ADMIN_IDLE_TIMEOUT_MS = 15 * 60_000;
const epochKey = 'histae.session.epoch';
const activityKey = 'histae.session.activity';
const renewalKey = 'histae.session.renewal';
const renewalInterval = 60_000;

// This value is a browser-local invalidation marker. It grants no access.
const volatile = new Map<string, string>();
function read(key: string) {
  try { return volatile.get(key) ?? localStorage.getItem(key); }
  catch { return 'locked'; }
}
function write(key: typeof epochKey | typeof activityKey | typeof renewalKey, value: string) {
  try {
    localStorage.setItem(key, value);
    volatile.delete(key);
  } catch {
    // When storage is disabled, only a fresh ceremony can unlock this document.
    volatile.set(key, value);
    try { localStorage.removeItem(key); } catch { /* Access denied. */ }
  }
}

export const browserSessionMarker = () => read(epochKey);
let epoch = browserSessionMarker();
let locked = epoch === 'locked';
let generation = 0;
let reads = new AbortController();
let lastActivity = Number(read(activityKey)) || Date.now();
let serverDeadline = Infinity;
let logoutStatus: 'idle' | 'pending' | 'failed' = 'idle';
const logoutListeners = new Set<() => void>();

export const getAdminLogoutStatus = () => logoutStatus;
export function subscribeAdminLogout(listener: () => void) {
  logoutListeners.add(listener);
  return () => { logoutListeners.delete(listener); };
}
export function setAdminLogoutStatus(status: typeof logoutStatus) {
  logoutStatus = status;
  logoutListeners.forEach(listener => listener());
}

export const sessionGeneration = () => generation;
export const sessionReadSignal = () => reads.signal;
export const ownsBrowserSession = () => browserSessionMarker() === epoch;
export const isAdminSessionLocked = () => locked;

export function rotateGeneration() {
  generation++;
  const previous = reads;
  reads = new AbortController();
  previous.abort();
  window.dispatchEvent(new Event(ADMIN_SESSION_CHANGED_EVENT));
}

export function remainingSessionTime() {
  const now = Date.now();
  if (lastActivity > now) return 0;
  return Math.min(lastActivity + ADMIN_IDLE_TIMEOUT_MS, serverDeadline) - now;
}

export function setServerDeadline(expiresAt: string) {
  const value = Date.parse(expiresAt);
  serverDeadline = Number.isFinite(value) ? value : 0;
}

export function recordActivity() {
  if (locked || remainingSessionTime() <= 0) return;
  lastActivity = Date.now();
  write(activityKey, String(lastActivity));
}

// Without Web Locks two renderers can read the same localStorage snapshot.
// A readwrite transaction serializes the reservation, never the HTTP request.
function reserveRenewal(current: () => boolean, send: () => void) {
  const open = indexedDB.open('histae-admin-activity', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('attempts');
  open.onsuccess = () => {
    const db = open.result;
    try {
      if (!current()) return;
      const tx = db.transaction('attempts', 'readwrite');
      const store = tx.objectStore('attempts');
      const request = store.get(renewalKey);
      request.onsuccess = () => {
        if (!current()) return;
        const now = Date.now();
        const last = request.result;
        if (last?.epoch === epoch && now - last.time < renewalInterval) return;
        store.put({ epoch, time: now }, renewalKey);
        tx.oncomplete = () => {
          if (!current()) return;
          write(renewalKey, String(now));
          send();
        };
      };
    } finally { db.close(); }
  };
}

// Claim the minute before sending, including when a network response is lost.
// Discard delayed reservations instead of scheduling a trailing renewal.
export function onHumanActivity(send: () => void, ready: () => boolean) {
  const owner = generation;
  const started = Date.now();
  const current = () => owner === generation && ready() && document.visibilityState === 'visible'
    && syncSession() && Date.now() - started < 1000;
  const due = () => {
    const previous = Number(read(renewalKey));
    return !(previous > 0 && Date.now() - previous < renewalInterval);
  };
  const claim = () => {
    if (!current() || !due()) return;
    write(renewalKey, String(Date.now()));
    send();
  };
  if (!navigator.locks) {
    if (volatile.has(epochKey)) return claim();
    if (!current() || !due()) return;
    try { reserveRenewal(current, send); }
    catch { /* No shared reservation available. Keep the current deadline. */ }
    return;
  }
  void navigator.locks.request('histae-admin-activity', { ifAvailable: true }, lock => {
    if (lock) claim();
  }).catch(() => { /* Keep the current deadline if coordination is unavailable. */ });
}

// Never replace a newer tab's marker with our own stale logout.
export function notifyAdminSessionExpired(remote = false) {
  if (locked) return;
  locked = true;
  if (!remote && ownsBrowserSession()) {
    epoch = 'locked';
    write(epochKey, epoch);
  }
  rotateGeneration();
  window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED_EVENT));
}

export function syncSession(checking = false) {
  const marker = read(epochKey);
  if (marker !== epoch) notifyAdminSessionExpired(true);
  if (locked) return false;
  const stored = Number(read(activityKey));
  if (stored > lastActivity && stored <= Date.now()) lastActivity = stored;
  const now = Date.now();
  if (lastActivity > now || now >= lastActivity + ADMIN_IDLE_TIMEOUT_MS) notifyAdminSessionExpired();
  // Only passive server checks may proceed past the cached server deadline.
  return !locked && (checking || now < serverDeadline);
}

// Only completed WebAuthn ceremonies can unlock a previously locked tab.
export function unlockAdminSession() {
  locked = false;
  lastActivity = Date.now();
  serverDeadline = Infinity;
  epoch = crypto.randomUUID();
  volatile.delete(renewalKey);
  try { localStorage.removeItem(renewalKey); } catch { /* Storage may be disabled. */ }
  write(activityKey, String(lastActivity));
  write(epochKey, epoch);
  rotateGeneration();
  setAdminLogoutStatus('idle');
}

export function restoreLocalDeadline() {
  const stored = read(activityKey);
  if (stored !== null && stored !== 'locked') lastActivity = Number(stored) || 0;
  else if (!locked) write(activityKey, String(lastActivity));
  // Readable but unwritable storage cannot prove activity after a reload.
  // A fresh ceremony in this document has its own in-memory epoch.
  if (volatile.has(activityKey) && !volatile.has(epochKey)) notifyAdminSessionExpired();
  return syncSession(true);
}

export function clearLegacySessions() {
  for (const [storage, keys] of [
    ['sessionStorage', ['histae_admin_access_token', 'histae_admin_refresh_token']],
    ['localStorage', ['auth_token', 'user_id']],
  ] as const) {
    for (const key of keys) {
      try { window[storage].removeItem(key); } catch { /* Storage may be disabled. */ }
    }
  }
}

window.addEventListener('storage', event => {
  if (event.key === epochKey || event.key === null) {
    volatile.clear();
    if (event.key === null || browserSessionMarker() !== epoch) {
      if (locked) {
        rotateGeneration();
        setAdminLogoutStatus('idle');
      } else notifyAdminSessionExpired(true);
    }
  } else if (event.key === activityKey) syncSession();
});
