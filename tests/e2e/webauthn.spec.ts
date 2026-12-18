import { expect, test } from '@playwright/test';
import { adminMetrics, adminSession, smsSafety } from '../fixtures';

test('registers and reuses a discoverable passkey with a virtual authenticator', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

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

  await page.route('**/api/admin/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/bootstrap/options')) {
      return route.fulfill({ json: { challenge_id: 'bootstrap-challenge', options: creationOptions } });
    }
    if (url.pathname.endsWith('/bootstrap/verify')) {
      verifications.push(route.request().postDataJSON());
      return route.fulfill({ json: adminSession });
    }
    if (url.pathname.endsWith('/login/options')) {
      return route.fulfill({ json: { challenge_id: 'login-challenge', options: requestOptions } });
    }
    if (url.pathname.endsWith('/login/verify')) {
      verifications.push(route.request().postDataJSON());
      return route.fulfill({ json: adminSession });
    }
    if (url.pathname.endsWith('/phone-blocklist')) return route.fulfill({ json: { entries: [], total: 0, ready: true, sources: [] } });
    if (url.pathname.endsWith('/sms-safety')) return route.fulfill({ json: smsSafety });
    if (url.pathname.endsWith('/auth/session')) return route.fulfill({ json: adminSession });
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

test('conceals an open legal editor and keeps it only until the session is locked', async ({ page }) => {
  const documents = [
    'terms_of_service_acceptance', 'privacy_notice_acknowledgement', 'sensitive_data_consent', 'location_consent',
  ].map(consent_type => ({
    consent_type, required_document_version: 'v1', review_reference: null, document_date: null,
    document_language: 'fr', document_url: 'https://example.org/' + consent_type,
  }));
  let checks = 0;
  await page.route('**/api/admin/**', route => {
    if (route.request().url().endsWith('/auth/session')) {
      checks++;
      return route.fulfill({ json: adminSession });
    }
    if (route.request().url().endsWith('/legal/documents')) return route.fulfill({ json: { documents } });
    return route.fulfill({ status: 404 });
  });
  await page.goto('/legal-documents');
  await page.getByText('Changer la version').first().click();
  const field = page.getByLabel('Nouvelle version');
  await field.fill('draft-version');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect(field).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.getByRole('button', { name: 'Reprendre la session' }).click();
  await expect(field).toBeVisible();
  await expect(field).toHaveValue('draft-version');
  await page.evaluate(() => localStorage.setItem('histae.session.activity', String(Date.now() - 16 * 60_000)));
  const before = checks;
  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
  expect(checks).toBe(before);
  await page.goto('/legal-documents');
  await expect(page).toHaveURL(/\/login$/);
  expect(checks).toBe(before);
});
