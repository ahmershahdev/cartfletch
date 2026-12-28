import { test, expect } from './fixture.js';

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
  await expect(page.locator('.directory a')).toHaveCount(9);
  await page.keyboard.press('Escape');
  await expect(page.locator('#explore summary')).toBeFocused();
  await page.getByRole('button', { name: 'Dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Jade' }).click();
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
