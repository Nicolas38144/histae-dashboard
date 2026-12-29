import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { checkLegalAccess } from '../e2e/legal-access.ts';
import { virtualPasskey } from '../e2e/passkey.ts';
import { localApiOrigin } from './local-api.mjs';

const apiUrl = process.env.HISTAE_REAL_API_URL;
const roles = ['admin', 'superadmin'];

test('legal documents on a disposable local API', {
  skip: !apiUrl && 'Set HISTAE_REAL_API_URL to the disposable API origin.',
}, async t => {
  const target = localApiOrigin(apiUrl);
  assert.ok(process.env.HISTAE_DISPOSABLE_DB === '1', 'Confirm a disposable local database with HISTAE_DISPOSABLE_DB=1.');
  const tokens = roles.map(role => {
    const key = `HISTAE_${role.toUpperCase()}_BOOTSTRAP`;
    const value = process.env[key]?.trim();
    delete process.env[key];
    assert.ok(value, `Missing ${key}`);
    return value;
  });
  assert.ok(tokens[0] !== tokens[1], 'Two distinct temporary bootstrap tokens are required.');

  // Ignore local Vite overrides and keep all browser traffic on this test server.
  const baseURL = 'http://localhost:4173';
  const server = await createServer({
    configFile: false, envFile: false, logLevel: 'silent',
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/api') },
    server: {
      host: '127.0.0.1', port: 4173, strictPort: true, hmr: false,
      proxy: { '/api': { target, changeOrigin: true, followRedirects: false } },
    },
  });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch();
  t.after(() => browser.close());
  for (const [index, role] of roles.entries()) {
    await t.test(role, async () => {
      const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
      try {
        await context.route('**/*', route => new URL(route.request().url()).origin === baseURL
          ? route.continue() : route.abort());
        const page = await context.newPage();
        await virtualPasskey(page);
        await page.goto('/login');
        await page.getByText('Enregistrer la première passkey').click();
        await page.getByLabel('Nom de la passkey').fill(`Recette locale ${role}`);
        // Never print a Playwright call log containing the bootstrap token.
        await page.getByLabel('Jeton d’enrôlement temporaire').fill(tokens[index])
          .catch(() => { throw new Error('Cannot fill the temporary enrollment field.'); });
        await page.getByRole('button', { name: 'Enregistrer cette passkey' }).click();
        await page.waitForURL('**/overview');
        const cookie = (await context.cookies(baseURL)).find(item => item.name === 'histae_admin_session');
        assert.ok(cookie?.httpOnly && cookie.sameSite === 'Strict' && cookie.path === '/', 'Unexpected local cookie attributes.');
        const sessionRole = await page.evaluate(async () =>
          (await (await fetch('/api/admin/auth/session', { redirect: 'error' })).json()).role);
        assert.equal(sessionRole, role);
        await checkLegalAccess(page, role);
        const status = await page.evaluate(async () =>
          (await fetch('/api/admin/legal/documents', { redirect: 'error' })).status);
        assert.equal(status, role === 'admin' ? 403 : 200);
        const logout = page.waitForResponse('**/api/admin/auth/logout');
        await page.getByText('Se déconnecter', { exact: true }).click();
        assert.ok((await logout).ok());
        await page.waitForURL('**/login');
      } finally {
        await context.close();
      }
    });
  }
});
