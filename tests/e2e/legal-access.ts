import { expect, type Page } from '@playwright/test';

export async function checkLegalAccess(page: Page, role: 'admin' | 'superadmin') {
  const link = page.getByRole('link', { name: 'Documents légaux' });
  const cards = page.getByRole('article');
  const edit = cards.getByRole('button', { name: 'Modifier', exact: true });
  await expect(page.getByRole('navigation')).toBeVisible();
  if (role === 'admin') {
    const reads: string[] = [];
    page.on('request', request => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/api/admin/legal/')) reads.push(path);
    });
    await expect(link).toHaveCount(0);
    await page.goto('/legal-documents');
    await expect(page.getByText('Publication réservée aux superadministrateurs.')).toBeVisible();
    await expect(link).toHaveCount(0);
    await expect(cards).toHaveCount(0);
    expect(reads).toEqual([]);
    return;
  }
  await link.press('Enter');
  await expect(page).toHaveURL(/\/legal-documents$/);
  await expect(cards).toHaveCount(6);
  await expect(edit).toHaveCount(6);
  await page.goto('/legal-documents');
  await expect(cards).toHaveCount(6);
  await expect(edit).toHaveCount(6);
  await edit.first().press('Enter');
  await expect(page.getByLabel('Texte Markdown')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
