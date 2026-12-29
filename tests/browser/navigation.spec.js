import { test, expect } from './fixture.js';

test('product care links open returns and warranty with responsive navigation', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/shop');
  await page.locator('.product-card .product-picture a').first().click();
  const care = page.getByRole('navigation', { name: 'After your purchase' });
  await page.getByText('Product details & shipping', { exact: true }).click();
  await expect(page.locator('.details-list')).toBeVisible();
  await expect(care.getByRole('link')).toHaveCount(2);
  await care.getByRole('link', { name: /^Returns/ }).click();
  await expect(page.getByRole('heading', { name: 'How returns work' })).toBeVisible();
  await expect(page.locator('#returns-panel .order-prompt')).toHaveCount(1);
  await expect(page.locator('#returns-panel .illustrated')).toHaveCount(0);
  await page.goBack();
  await care.getByRole('link', { name: /^Warranty/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/warranty$/);
  await expect(page.getByRole('heading', { name: 'Fault or damage' })).toBeVisible();
  for (const path of ['/returns', '/tracking', '/warranty', '/privacy', '/terms', '/support']) {
    await page.goto(path);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      path,
    ).toBeLessThanOrEqual(0);
  }
});

test('shopper layouts fit the viewport and customer care is keyboard navigable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/', '/shop', '/account', '/collections', '/offers', '/faq']) {
    const response = await page.goto(path);
    expect(response.status(), path).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  const care = page.getByRole('navigation', { name: 'Customer care' });
  await expect(care.locator('[aria-current="page"]')).toHaveText('Questions');
  const filter = page.locator('#faq-filter');
  await filter.fill('nomatchingquestion');
  await expect(page.locator('#faq-empty')).toBeVisible();
  await filter.clear();
  await expect(page.locator('#faq-empty')).toBeHidden();
  await care.getByRole('link', { name: 'Warranty' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/warranty$/);
  await expect(care.locator('[aria-current="page"]')).toHaveText('Warranty');
});

test('shop the photo, return to the top and recover from missing pages', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const pins = page.locator('.hero-visual a');
  await expect(pins).toHaveCount(4);
  await pins.first().focus();
  await expect(pins.first()).toHaveAccessibleName(/Studio Wireless Headphones/);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/product\/studio-headphones$/);
  await page.goto('/');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.getByRole('link', { name: 'Back to top' }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  const response = await page.goto('/missing-page');
  expect(response.status()).toBe(404);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await page.getByLabel('Search the collection').fill('headphones');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('link', { name: 'View Studio Wireless Headphones' })).toBeVisible();
});

test('browse finishes, toggle light, and apply a public code', async ({ page }) => {
  await page.goto('/');
  await page.locator('#explore summary').click();
  await expect(page.locator('#explore .directory > a')).toHaveCount(9);
  await page.keyboard.press('Escape');
  await expect(page.locator('#explore summary')).toBeFocused();
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Jade', exact: true }).click();
  await page.locator('.lamp:visible').click();
  await expect(page).toHaveURL(/halo-dome-lamp-jade$/);
  await expect(page.locator('[data-viewing]')).toContainText('1 viewing');
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.locator('#bag-count')).toHaveText('1');
  await page.goto('/offers');
  await page.getByRole('link', { name: 'Apply to bag' }).click();
  await expect(page.getByLabel('Promo code')).toHaveValue('FLETCH10');
  await expect(page.locator('.summary')).toContainText('11.90');
});

test('spotlight respects keyboard selection, section links and motion preferences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('link', { name: /studio edit/i })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Halo Dome');
  const finishes = page.getByRole('group', { name: 'Lamp finish' });
  await finishes.getByRole('button', { name: 'Cobalt' }).focus();
  await page.keyboard.press('ArrowRight');
  const clay = finishes.getByRole('button', { name: 'Clay' });
  await expect(clay).toBeFocused();
  await expect(clay).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.lamp:visible')).toHaveAttribute('href', '/product/halo-dome-lamp-clay');
  await expect(page.locator('.finish-link:visible')).toContainText('Clay');
  await expect(page.locator('.lamp:visible img')).toHaveJSProperty('complete', true);
  const next = page.getByRole('link', { name: 'Scroll to shop the scene' });
  await expect(next).toHaveCount(0);
  await page.goto('/#collection');
  await expect(page).toHaveURL(/#collection$/);
  await page.getByRole('link', { name: 'Back to top' }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test('dropdown links survive focus and open their destination', async ({ page }) => {
  await page.goto('/faq');
  await page.locator('#explore summary').click();
  const link = page.locator('#explore a[href="/shop"]');
  await link.focus();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/shop$/);
  if (await page.locator('#help-menu summary').isVisible()) {
    await page.locator('#help-menu summary').click();
    await page.locator('#help-menu .directory > a[href="/returns"]').click();
    await expect(page).toHaveURL(/\/returns$/);
    await page.locator('#edits summary').click();
    await page.locator('#edits .directory > a[href="/collections"]').click();
    await expect(page).toHaveURL(/\/collections$/);
  }
});

test('product finishes preserve the document, bag target and history', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/product/halo-dome-lamp-cobalt');
  const doc = await page.evaluateHandle(() => document);
  await page.locator('[data-variant][href$="-jade"]').click();
  await expect(page).toHaveURL(/lamp-jade$/);
  expect(await doc.evaluate((d) => d === document)).toBe(true);
  await expect(page.locator('.detail-actions [data-add]')).toHaveAttribute(
    'data-add',
    'halo-dome-lamp-jade',
  );
  await expect(page.locator('[data-viewing]')).toHaveAttribute('data-viewing', 'halo-dome-lamp-jade');
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', /lamp-jade$/);
  await page.goBack();
  await expect(page.locator('.detail-picture')).toHaveAttribute('data-finish', '1');
  await expect(page.locator('.detail-copy [data-compare]')).toHaveAttribute(
    'data-compare',
    'halo-dome-lamp-cobalt',
  );
});
