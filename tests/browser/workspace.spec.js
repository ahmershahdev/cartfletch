import { test, expect } from './fixture.js';

test('profile, private phone, opt-in pin and wallet', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let requests = 0;
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    requests++;
    return route.fulfill({ path: 'public/images/mug.jpg' });
  });
  await page.goto('/account');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const form = page.locator('[data-form="register"]');
  await form.getByLabel('Full name').fill('Gallery Shopper');
  await form.getByLabel('Email address').fill('gallery@example.test');
  await form.getByLabel('New password').fill('Synthetic-password-2026');
  await form.getByRole('button', { name: 'Create account' }).click();
  await page.getByLabel('Verification code').fill(await page.locator('[data-test-code]').textContent());
  await page.getByRole('button', { name: 'Verify email' }).click();
  await page.getByLabel('Username', { exact: true }).fill('gallery123');
  await page.getByLabel('Phone (optional)').fill('+1 555 111 2222');
  await page.getByRole('button', { name: 'Update profile' }).click();
  await expect(page.getByLabel('Phone (optional)')).toHaveValue('+15551112222');
  await page.getByText('Add address', { exact: true }).click();
  const address = page.locator('[data-editor=address]');
  await address.getByLabel('Label').fill('Studio');
  await address.getByLabel('Shipping address').fill('125 Gallery Road');
  expect(requests).toBe(0);
  await address.getByText('Open map').click();
  await address.getByText('Place pin at map center').click();
  await expect(address.locator('output')).toContainText(',');
  await address.getByText('Save address').click();
  await expect(page.getByText('Studio · Default')).toBeVisible();
  await page.getByLabel('Public or private code').fill('FLETCH10');
  await page.getByRole('button', { name: 'Save code' }).click();
  await expect(page.locator('#wallet h3')).toContainText('FLETCH10');
  await page.reload();
  await expect(page.getByText('Studio · Default')).toBeVisible();
  expect(errors).toEqual([]);
});

test('predictive search, editorial pages and team access', async ({ page }) => {
  await page.goto('/collections');
  const search = page.getByRole('combobox', { name: 'Search catalog' });
  await search.fill('headphones');
  await expect(page.locator('#matches [role=option]').first()).toBeVisible();
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/product\//);
  await page.goto('/faq');
  await page.locator('#faq-filter').fill('coupon');
  await expect(page.locator('.reading details:visible').first()).toContainText(/coupon/i);
  await page.goto('/admin');
  await expect(page.getByText('Sign in for staff access')).toBeVisible();
  for (const path of ['/terms', '/privacy', '/warranty', '/tracking', '/returns', '/vendor']) {
    expect((await page.goto(path)).status()).toBe(200);
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
});

test('sign-in, registration and recovery share the same document and panel', async ({ page }) => {
  await page.goto('/account');
  await page.waitForSelector('[data-form=login]');
  const shell = await page.locator('.auth-layout').elementHandle();
  const docs = [];
  page.on('request', (req) => {
    if (req.isNavigationRequest()) docs.push(req.url());
  });
  const address = 'shopper@example.test';
  await page.getByLabel('Email address').fill(address);
  await page.getByLabel('Password', { exact: true }).fill('Synthetic-password-2026');
  await page.locator('[data-auth-mode=register]').click();
  await expect(page.getByLabel('New password')).toHaveValue('');
  await expect(page.getByLabel('Email address')).toHaveValue(address);
  await page.goBack();
  await expect(page.locator('[data-form=login]')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(page.getByLabel('Email address')).toHaveValue(address);
  await page.getByRole('button', { name: 'Return to sign in' }).click();
  await page.goBack();
  await expect(page.locator('[data-form=password-reset]')).toBeVisible();
  await page.goForward();
  await expect(page.locator('[data-form=login]')).toBeVisible();
  expect(await shell.evaluate((node) => node === document.querySelector('.auth-layout'))).toBe(true);
  expect(docs).toEqual([]);
});
