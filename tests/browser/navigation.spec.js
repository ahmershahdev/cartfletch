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

test('spotlight respects keyboard selection, section links and motion preferences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('link', {name: /studio edit/i})).toHaveCount(0);
  await expect(page.getByRole('heading', {level:1})).toHaveText('Halo Dome');
  const finishes = page.getByRole('group', {name:'Lamp finish'});
  await finishes.getByRole('button', {name:'Cobalt'}).focus();
  await page.keyboard.press('ArrowRight');
  const clay = finishes.getByRole('button', {name:'Clay'});
  await expect(clay).toBeFocused();
  await expect(clay).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.lamp:visible')).toHaveAttribute('href','/product/halo-dome-lamp-clay');
  await expect(page.locator('.finish-link:visible')).toContainText('Clay');
  await expect(page.locator('.lamp:visible img')).toHaveJSProperty('complete',true);
  const next = page.getByRole('link',{name:'Scroll to shop the scene'});
  if (await next.isVisible()) {
    await next.click();
    await expect(page).toHaveURL(/#scene$/);
    await expect.poll(() => page.evaluate(() =>
      Math.abs(document.querySelector('#scene').getBoundingClientRect().top -
        document.querySelector('header').getBoundingClientRect().bottom)
    )).toBeLessThan(3);
  }
  await page.getByRole('link',{name:'Fresh finds',exact:true}).click();
  await expect(page).toHaveURL(/#collection$/);
  await page.getByRole('link',{name:'Back to top'}).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});
