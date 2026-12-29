import { catalog, documents } from '../legal-fixtures';
import { expect, test, type Page } from '@playwright/test';
import { virtualPasskey } from './passkey';
import { checkLegalAccess } from './legal-access';
import { adminMetrics, adminSession, smsSafety } from '../fixtures';

// These flows load several full Vite pages, including after a session change.
test.describe.configure({ timeout: 60_000 });

async function enroll(page: Page, role: 'admin' | 'superadmin' = 'superadmin') {
  await virtualPasskey(page);
  const session = { ...adminSession, role };

  const challenge = Buffer.from('histae-dashboard-challenge').toString('base64url');
  const userId = Buffer.from(adminSession.user_id).toString('base64url');
  const creationOptions = {
    challenge,
    rp: { id: 'localhost', name: 'Histae Administration' },
    user: { id: userId, name: 'admin-fixture', displayName: 'Admin Fixture' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    timeout: 30_000,
    attestation: 'none',
    excludeCredentials: [],
    authenticatorSelection: {
      residentKey: 'required',
      requireResidentKey: true,
      userVerification: 'required',
    },
  };
  const requestOptions = {
    challenge: Buffer.from('histae-login-challenge').toString('base64url'),
    rpId: 'localhost',
    timeout: 30_000,
    userVerification: 'required',
    allowCredentials: [],
  };
  const verifications: unknown[] = [];
  const protectedReads: string[] = [];

  await page.route('**/api/admin/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/bootstrap/options')) {
      return route.fulfill({ json: { challenge_id: 'bootstrap-challenge', options: creationOptions } });
    }
    if (url.pathname.endsWith('/bootstrap/verify')) {
      verifications.push(route.request().postDataJSON());
      return route.fulfill({ json: session });
    }
    if (url.pathname.endsWith('/login/options')) {
      return route.fulfill({ json: { challenge_id: 'login-challenge', options: requestOptions } });
    }
    if (url.pathname.endsWith('/login/verify')) {
      verifications.push(route.request().postDataJSON());
      return route.fulfill({ json: session });
    }
    protectedReads.push(url.pathname);
    if (url.pathname.endsWith('/phone-blocklist')) return route.fulfill({ json: { entries: [], total: 0, ready: true, sources: [] } });
    if (url.pathname.endsWith('/sms-safety')) return route.fulfill({ json: smsSafety });
    if (url.pathname.endsWith('/auth/session') || url.pathname.endsWith('/auth/session/activity')) {
      return route.fulfill({ json: session });
    }
    if (url.pathname.startsWith('/api/admin/legal/')) {
      if (role === 'admin') return route.fulfill({ status: 403 });
      if (url.pathname.endsWith('/documents')) return route.fulfill({ json: catalog({ documents }) });
      if (url.pathname.endsWith('/content')) return route.fulfill({ json: {
        slug: 'terms-of-use', consent_type: documents[0].consent_type, active_version: documents[0].required_document_version,
        content_version: documents[0].required_document_version, draft: null, history: [],
        translations: { fr: '# Texte', en: '# English', es: '# Español', it: '# Italiano' },
      } });
    }
    if (url.pathname.endsWith('/metrics')) return route.fulfill({ json: adminMetrics });
    return route.fulfill({ status: 404, json: { error: { code: 'fixture_missing', message: 'Fixture absente.' } } });
  });

  await page.goto('/login');
  await page.getByText('Enregistrer la première passkey').click();
  await page.getByLabel('Nom de la passkey').fill('Clé virtuelle de test');
  await page.getByLabel('Jeton d’enrôlement temporaire').fill('bootstrap-fixture');
  await page.getByRole('button', { name: 'Enregistrer cette passkey' }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole('heading', { name: 'Vue d’ensemble' })).toBeVisible();
  return { verifications, protectedReads };
}

for (const role of ['admin', 'superadmin'] as const) {
  test(`checks legal access by menu and direct URL as ${role}`, async ({ page }) => {
    await enroll(page, role);
    await checkLegalAccess(page, role);
  });
}

test('registers and reuses a discoverable passkey with a virtual authenticator', async ({ page }) => {
  const { verifications } = await enroll(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Se connecter avec une passkey' }).click();
  await expect(page).toHaveURL(/\/overview$/);

  expect(verifications).toHaveLength(2);
  expect(verifications[0]).toMatchObject({ bootstrap_token: 'bootstrap-fixture', challenge_id: 'bootstrap-challenge' });
  expect(verifications[1]).toMatchObject({ challenge_id: 'login-challenge' });
  expect(JSON.stringify(verifications)).toContain('public-key');
  await expect.poll(() => page.evaluate(() => ({ local: Object.keys(localStorage).sort(), session: sessionStorage.length })))
    .toEqual({ local: ['histae.session.activity', 'histae.session.epoch'], session: 0 });
});

for (const mode of ['denied', 'read-only'] as const) {
  test(`requires a fresh passkey after reload when local storage is ${mode}`, async ({ page }) => {
    await page.addInitScript(access => {
      if (access === 'read-only') {
        Storage.prototype.setItem = () => { throw new DOMException('Quota exhausted', 'QuotaExceededError'); };
      } else {
        Object.defineProperty(window, 'localStorage', {
          get() { throw new DOMException('Storage denied', 'SecurityError'); },
        });
      }
    }, mode);
    await checkStorageLock(page);
  });
}

async function checkStorageLock(page: Page) {
  const { verifications, protectedReads } = await enroll(page);
  const title = page.getByRole('heading', { name: 'Vue d’ensemble' });
  const login = page.getByRole('button', { name: 'Se connecter avec une passkey' });
  await page.goto('/login');
  protectedReads.length = 0;
  await login.click();
  await expect(title).toBeVisible();
  await expect.poll(() => protectedReads.some(path => path.endsWith('/metrics'))).toBe(true);
  protectedReads.length = 0;
  await page.reload();
  await expect(login).toBeVisible();
  await expect(title).toBeHidden();
  await page.goto('/legal-documents');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('article')).toHaveCount(0);
  expect(protectedReads).toEqual([]);
  await login.click();
  await expect(title).toBeVisible();
  expect(verifications).toHaveLength(3);
}

test('conceals an open legal editor and keeps it only until the session is locked', async ({ page }) => {
  let checks = 0;
  let renewals = 0;
  await page.route('**/api/admin/**', route => {
    if (route.request().url().endsWith('/auth/session/activity')) {
      renewals++;
      expect(route.request().method()).toBe('POST');
      expect(route.request().postData()).toBeNull();
      return route.fulfill({ json: adminSession });
    }
    if (route.request().url().endsWith('/auth/session')) {
      checks++;
      return route.fulfill({ json: adminSession });
    }
    if (route.request().url().endsWith('/legal/documents')) return route.fulfill({ json: catalog({ documents }) });
    return route.fulfill({ status: 404 });
  });
  await page.goto('/legal-documents');
  await page.getByRole('button', { name: 'Actions avancées' }).first().click();
  await page.getByRole('menuitem', { name: 'Publier une édition archivée' }).click();
  const field = page.getByLabel(/Référence de validation juridique/);
  await field.pressSequentially('draft-reference');
  await expect.poll(() => renewals).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect(field).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect.poll(() => checks).toBeGreaterThan(1);
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('draft-reference');
  expect(renewals).toBe(1);
  await page.evaluate(() => localStorage.setItem('histae.session.activity', String(Date.now() - 16 * 60_000)));
  const before = checks;
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
  expect(checks).toBe(before);
  await page.goto('/legal-documents');
  await expect(page).toHaveURL(/\/login$/);
  expect(checks).toBe(before);
});

test('prevents an older legal draft from overwriting the revision saved in another tab', async ({ context, page }) => {
  const translations = { fr: '# Texte', en: '# English', es: '# Español', it: '# Italiano' };
  const version = documents[0].required_document_version;
  const draft = { revision: 'r1', base_version: version, translations, in_review: false };
  const writes: unknown[] = [];
  await context.route('**/api/admin/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/auth/session') || path.endsWith('/auth/session/activity')) return route.fulfill({ json: adminSession });
    if (path.endsWith('/legal/documents')) return route.fulfill({ json: catalog({ documents }) });
    if (path.endsWith('/legal/content')) {
      if (request.method() === 'PATCH') {
        const body = request.postDataJSON();
        writes.push(body);
        draft.revision = 'r2';
        draft.translations = body.translations;
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: {
        slug: 'terms-of-use', consent_type: documents[0].consent_type, active_version: version,
        content_version: version, translations, draft, history: [],
      } });
    }
    return route.fulfill({ status: 404 });
  });
  const other = await context.newPage();
  const edit = (tab: Page) => tab.getByRole('button', { name: 'Modifier', exact: true }).first().click();
  const save = (tab: Page) => tab.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
  const field = (tab: Page) => tab.getByLabel('Texte Markdown');
  for (const tab of [page, other]) {
    await tab.goto('/legal-documents');
    await edit(tab);
    await expect(field(tab)).toHaveValue(translations.fr);
  }
  await field(page).fill('# Ancienne saisie');
  await field(other).fill('# Nouvelle version');
  await save(other);
  await expect(other.getByText('Modifications enregistrées.')).toBeVisible();
  await save(page);
  await expect(page.getByText(/La ressource a changé/)).toBeVisible();
  await edit(page);
  await expect(field(page)).toHaveValue('# Nouvelle version');
  expect(writes).toEqual([{
    slug: 'terms-of-use', expected_version: version, draft_revision: 'r1',
    action: 'save', translations: { ...translations, fr: '# Nouvelle version' },
  }]);
});

test('renews on keyboard input while a protected module is still loading', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let renewals = 0;
  await page.route(/\/src\/pages\/LegalDocuments\.tsx(\?|$)/, async route => {
    await gate;
    await route.continue();
  });
  await page.route('**/api/admin/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/session/activity')) {
      renewals++;
      return route.fulfill({ json: adminSession });
    }
    if (path.endsWith('/auth/session')) return route.fulfill({ json: adminSession });
    if (path.endsWith('/legal/documents')) return route.fulfill({ json: catalog({ documents }) });
    return route.fulfill({ status: 404 });
  });
  const loading = page.waitForRequest(/\/src\/pages\/LegalDocuments\.tsx(\?|$)/);
  await page.goto('/legal-documents', { waitUntil: 'domcontentloaded' });
  await loading;
  try {
    await expect(page.getByRole('progressbar')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect.poll(() => renewals).toBe(1);
    await expect(page.getByRole('article')).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByRole('article')).toHaveCount(6);
});

test('serializes simultaneous interactions without Web Locks', async ({ context, page }) => {
  await page.clock.install();
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'locks', { value: undefined });
    // Both renderers see the same pre-interaction snapshot on their first read.
    const key = 'histae.session.renewal';
    const snapshot = localStorage.getItem(key);
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (name === key) {
        Storage.prototype.getItem = read;
        document.documentElement.dataset.claimed = 'yes';
        return snapshot;
      }
      return read.call(this, name);
    };
  });
  let posts = 0;
  await context.route('**/api/admin/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/session/activity')) {
      expect(route.request().method()).toBe('POST');
      posts++;
      return route.fulfill({ json: adminSession });
    }
    if (path.endsWith('/auth/session')) return route.fulfill({ json: adminSession });
    if (path.endsWith('/legal/documents')) return route.fulfill({ json: catalog({ documents }) });
    return route.fulfill({ status: 404 });
  });
  const tabs = [page, await context.newPage()];
  await Promise.all(tabs.map(async tab => {
    await tab.goto('/legal-documents');
    await expect(tab.getByRole('article')).toHaveCount(6);
  }));
  const interact = () => Promise.all(tabs.map(tab => tab.keyboard.press('Tab')));
  await interact();
  for (const tab of tabs) await expect(tab.locator('html')).toHaveAttribute('data-claimed', 'yes');
  await expect.poll(() => posts).toBe(1);
  await page.clock.fastForward(30_000);
  await interact();
  await page.clock.fastForward(31_000);
  for (const tab of tabs) await expect(tab.getByRole('article')).toHaveCount(6);
  expect(posts).toBe(1);
  await interact();
  await expect.poll(() => posts).toBe(2);
});

test('shares the activity limit between tabs and closes both after revocation', async ({ context, page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  let expires = now + 50_000;
  let checks = 0;
  let renewals = 0;
  let revoked = false;
  let delayCheck = false;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await context.route('**/api/admin/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/session') || path.endsWith('/auth/session/activity')) {
      if (revoked) return route.fulfill({ status: 401, json: { error: { code: 'admin_session_invalid' } } });
      if (path.endsWith('/activity')) {
        renewals++;
        expires = now + 600_000;
      } else {
        checks++;
        if (delayCheck && route.request().frame().page() === page) await gate;
      }
      return route.fulfill({ json: { ...adminSession, expires_at: new Date(expires).toISOString() } });
    }
    if (path.endsWith('/sms-safety')) return route.fulfill({ json: smsSafety });
    if (path.endsWith('/phone-blocklist')) return route.fulfill({ json: { entries: [], total: 0, ready: true, sources: [] } });
    if (path.endsWith('/metrics')) return route.fulfill({ json: adminMetrics });
    return route.fulfill({ status: 404 });
  });
  const title = { name: 'Vue d’ensemble' };
  const other = await context.newPage();
  await other.goto('/overview');
  await expect(other.getByRole('heading', title)).toBeVisible();
  await page.goto('/overview');
  await expect(page.getByRole('heading', title)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown')));
  expect(renewals).toBe(0);
  await page.keyboard.press('Tab');
  await expect.poll(() => renewals).toBe(1);
  await other.keyboard.press('Tab');
  // Let the second tab finish its Web Lock check within the same minute.
  await other.evaluate(() => navigator.locks.request('histae-admin-activity', () => undefined));
  expect(renewals).toBe(1);
  const before = checks;
  await page.clock.fastForward(61_000);
  await expect.poll(() => checks).toBeGreaterThan(before);
  await expect(page.getByRole('heading', title)).toBeVisible();
  await expect(other.getByRole('heading', title)).toBeVisible();
  expect(renewals).toBe(1);
  await other.keyboard.press('Tab');
  await expect.poll(() => renewals).toBe(2);
  delayCheck = true;
  const pending = page.waitForRequest('**/auth/session');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await pending;
  await expect(page.getByRole('heading', title)).toBeHidden();
  revoked = true;
  await other.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(other).toHaveURL(/\/login$/);
  await expect(page).toHaveURL(/\/login$/);
  release();
  for (const tab of [other, page]) {
    await expect(tab.getByRole('button', { name: 'Se connecter avec une passkey' })).toBeVisible();
    await expect(tab.getByRole('heading', title)).toBeHidden();
  }
});
