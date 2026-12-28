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
  await page.getByRole('link', { name: 'Back to top' }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  const response = await page.goto('/missing-page');
  expect(response.status()).toBe(404);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await page.getByLabel('Search the collection').fill('headphones');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('link', { name: 'View Studio Wireless Headphones' })).toBeVisible();
});
