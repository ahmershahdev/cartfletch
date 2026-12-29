import { test, expect } from './fixture.js';

test('administrator promotions, campaign, account restriction and appeal workflow', async ({
  page,
  browser,
}, testInfo) => {
  if (process.env.CARTFLETCH_WEB_COVERAGE === '1') test.slow();
  await page.goto('/account');
  const login = page.locator('form[data-form=login]');
  await login.getByLabel('Email address').fill('browser-admin@example.test');
  await login.getByLabel('Password', { exact: true }).fill('Synthetic-admin-browser-password-2026');
  await login.getByRole('button', { name: 'Sign in' }).click();
  await page
    .getByLabel('Verification code')
    .fill(await page.locator('[data-test-code]').textContent());
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByRole('link', { name: 'Open operations' })).toBeVisible();
  await page.getByRole('link', { name: 'Open operations' }).click();
  await page.getByRole('tab', { name: 'Promotions' }).click();
  const promotion = page.locator('form[data-form=promotion]');
  const code = ('CF-' + testInfo.project.name + '-' + Date.now()).toUpperCase();
  await promotion.getByLabel('Code', { exact: true }).fill(code);
  await promotion.getByLabel('Discount percent').fill('15');
  await promotion.getByLabel('Minimum subtotal in cents').fill('0');
  await promotion.getByLabel('Maximum uses').fill('10');
  await promotion.getByLabel('Uses per shopper').fill('1');
  await promotion.getByLabel('Duration in days').fill('7');
  await promotion.getByRole('button', { name: 'Create promotion' }).click();
  const promo = page.locator('[data-section=growth] .ticket').filter({ hasText: code });
  await expect(promo).toBeVisible();
  await promo.getByRole('button', { name: 'Pause promotion' }).click();
  await expect(promo.getByRole('button', { name: 'Activate promotion' })).toBeVisible();
  await promo.getByRole('button', { name: 'Activate promotion' }).click();
  await expect(promo.getByRole('button', { name: 'Pause promotion' })).toBeVisible();
  const campaign = page.locator('form[data-form=campaign]');
  const campaignTitle = 'Local fixture campaign ' + testInfo.project.name + ' ' + Date.now();
  await campaign.getByLabel('Campaign title').fill(campaignTitle);
  await campaign.getByLabel('Message').fill('Synthetic promotion for opted-in shoppers.');
  await campaign.getByRole('button', { name: 'Queue campaign' }).click();
  await expect(page.getByText(campaignTitle, { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Reports' }).click();
  await expect(page.getByRole('heading', { name: 'Platform sales report' })).toBeVisible();
  await expect(
    page.locator('[data-section=reports]').getByText('Audit chain verified'),
  ).toBeVisible();
  const customer = await browser.newContext();
  try {
    const shopper = await customer.newPage();
    await shopper.goto('/account');
    await shopper.getByRole('button', { name: 'Create account', exact: true }).click();
    const register = shopper.locator('form[data-form=register]');
    const email = `appeal-${testInfo.project.name}-${Date.now()}@example.test`;
    await register.getByLabel('Full name').fill('Appeal Fixture');
    await register.getByLabel('Email address').fill(email);
    await register.getByLabel('New password').fill('Strong-local-password-2026!');
    await register.getByRole('button', { name: 'Create account' }).click();
    await expect(shopper.getByRole('heading', { name: 'Check your inbox.' })).toBeVisible();
    await shopper
      .getByLabel('Verification code')
      .fill(await shopper.locator('[data-test-code]').textContent());
    await shopper.getByRole('button', { name: 'Verify email' }).click();
    await expect(shopper.getByRole('heading', { name: 'Hello, Appeal Fixture.' })).toBeVisible();
    await shopper.getByLabel('Promotional messages').check();
    await shopper.getByRole('button', { name: 'Save preferences' }).click();
    await expect(shopper.getByLabel('Promotional messages')).toBeChecked();
    await page.goto('/operations');
    await page.getByRole('tab', { name: 'Accounts & appeals' }).click();
    const account = page.locator('[data-section=accounts] details').filter({ hasText: email });
    await account.locator('summary').click();
    await account.getByLabel('Reason').fill('Synthetic platform restriction.');
    await account.getByRole('button', { name: 'Restrict account' }).click();
    await expect(account).toContainText('Restricted');
    await shopper.goto('/account');
    const signIn = shopper.locator('form[data-form=login]');
    await signIn.getByLabel('Email address').fill(email);
    await signIn.getByLabel('Password', { exact: true }).fill('Strong-local-password-2026!');
    await signIn.getByRole('button', { name: 'Sign in' }).click();
    await shopper
      .getByLabel('Verification code')
      .fill(await shopper.locator('[data-test-code]').textContent());
    await shopper.getByRole('button', { name: 'Verify email' }).click();
    await expect(shopper.getByRole('heading', { name: 'Account restricted' })).toBeVisible();
    const appealText = 'Please review this synthetic restriction for ' + email;
    await shopper.getByLabel('Your appeal').fill(appealText);
    await shopper.getByRole('button', { name: 'Submit appeal' }).click();
    await expect(shopper.getByText('open', { exact: true })).toBeVisible();
    await page.goto('/operations');
    await page.getByRole('tab', { name: 'Accounts & appeals' }).click();
    const appeal = page
      .locator('[data-section=accounts] article.ticket')
      .filter({ hasText: appealText })
      .last();
    await appeal.getByLabel('Decision').selectOption('approved');
    await appeal.getByLabel('Resolution').fill('Synthetic appeal approved after review.');
    await appeal.getByRole('button', { name: 'Resolve appeal' }).click();
    await expect(appeal.getByText('approved', { exact: true })).toBeVisible();
  } finally {
    await customer.close();
  }
});

test('staff sign-in, dashboard navigation, report controls and cross-tab sign-out', async ({
  page,
}) => {
  expect((await page.goto('/admin')).status()).toBe(401);
  await page.getByRole('link', { name: 'Sign in for staff access' }).click();
  const login = page.locator('form[data-form=login]');
  await login.getByLabel('Email address').fill('browser-admin@example.test');
  await login.getByLabel('Password', { exact: true }).fill('Synthetic-admin-browser-password-2026');
  await login.getByRole('button', { name: 'Sign in' }).click();
  await page
    .getByLabel('Verification code')
    .fill(await page.locator('[data-test-code]').textContent());
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.locator('.metric')).toHaveCount(4);
  await page.getByLabel('Reporting period').selectOption('7');
  await expect(page.locator('#date-range option[selected]')).toHaveAttribute('value', '7');
  await page.getByLabel('Chart metric').selectOption('units');
  await expect(page.getByRole('slider')).toHaveAccessibleName(/Units sold/);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('cartfletch-7d.csv');
  const documents = [];
  page.on('request', (r) => {
    if (r.isNavigationRequest()) documents.push(r.url());
  });
  const nav = page.locator('#admin-nav');
  await expect(nav).toBeVisible();
  await expect(page.locator('#rail-toggle')).toHaveCount(0);
  async function section(key) {
    await nav.locator('[data-desk="' + key + '"]').click();
    await expect(nav.locator('[data-desk="' + key + '"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.desk-guide')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy();
  }
  await section('catalog');
  await page.locator('.desk-guide summary').click();
  const row = page.locator('.listing-row').first();
  const name = await row.locator('h3').textContent();
  await row.getByText('Move to Trash').click();
  await page.getByRole('dialog').getByText('Cancel').click();
  await expect(row.locator('form')).not.toHaveAttribute('aria-busy', 'true');
  await row.getByText('Move to Trash').click();
  await page.getByRole('dialog').getByText('Move to Trash', { exact: true }).click();
  await expect(row.locator('h3')).not.toHaveText(name);
  await section('trash');
  await expect(row.locator('h3')).toHaveText(name);
  await row.getByText('Restore').click();
  await page.getByRole('dialog').getByText('Restore', { exact: true }).click();
  await expect(page.getByText('Trash is empty')).toBeVisible();
  await page.goBack();
  await expect(row.locator('h3')).toHaveText(name);
  await expect(row.getByText('Hidden')).toBeVisible();
  await page.goForward();
  await expect(page.getByText('Trash is empty')).toBeVisible();
  for (const key of ['support', 'fulfillment', 'vendors', 'security']) await section(key);
  const password = page.locator('[data-method=lock]');
  const authenticator = page.locator('[data-method=phone]');
  const current = password.getByLabel('Current password');
  await expect(current).toBeHidden();
  await password.locator('summary').press('Enter');
  await expect(current).toBeFocused();
  await current.fill('discard on close');
  await authenticator.locator('summary').click();
  await expect(current).toBeHidden();
  await expect(current).toHaveValue('');
  await expect(authenticator.getByLabel('Password', { exact: true })).toBeVisible();
  await authenticator.locator('summary').press('Space');
  await expect(authenticator.locator('form')).toBeHidden();
  await expect(page.getByRole('switch')).toHaveCount(3);
  const offers = page.getByRole('switch', { name: /Promotional messages/ });
  const checked = await offers.isChecked();
  await offers.press('Space');
  await expect(offers).toBeChecked({ checked: !checked });
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await page.getByRole('dialog').getByText('Cancel').click();
  await section('operations');
  const picker = page.getByRole('combobox', { name: 'Switch tool' });
  await picker.selectOption('growth');
  await expect(page.locator('[data-section=growth]')).toBeVisible();
  await expect(page.locator('[data-section=inventory]')).toBeHidden();
  await picker.selectOption('inventory');
  await expect(page.locator('#stock-search')).toBeVisible();
  await section('overview');
  await page.locator('#admin-search').click();
  await page.getByRole('searchbox').fill('team');
  await page.getByRole('searchbox').press('Enter');
  await expect(page.locator('[data-editor=grant] input[type=password]')).toBeVisible();
  expect(documents).toEqual([]);
  const session = await (await page.request.get('/api/session')).json();
  const response = await page.request.post('/api/logout', {
    headers: { 'X-CSRF-Token': session.csrf, Origin: new URL(page.url()).origin },
    data: {},
  });
  expect(response.ok()).toBeTruthy();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('link', { name: 'Sign in for staff access' })).toBeVisible();
});
