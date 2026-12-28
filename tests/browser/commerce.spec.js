import { test, expect } from './fixture.js';

test('shop, save, add, checkout and order details', async ({ page }, testInfo) => {
  const faults = [];
  page.on('pageerror', (error) => faults.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /Content Security Policy/.test(msg.text()))
      faults.push(msg.text());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Find your kind of good.' })).toBeVisible();
  if (testInfo.project.name !== 'webkit')
    await page.screenshot({
      caret: 'initial',
      path: `test-results/${testInfo.project.name}-home.png`,
      fullPage: true,
    });
  await page.getByRole('link', { name: 'Explore the collection' }).click();
  await expect(page.getByRole('heading', { name: 'Shop the collection.' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search products' }).last().fill('headphones');
  await page.getByRole('button', { name: 'Apply' }).click();
  await page.waitForURL((url) => url.pathname === '/shop' && url.searchParams.get('q') === 'headphones');
  await expect(page.getByRole('heading', { name: 'Studio Wireless Headphones' })).toBeVisible();
  await page.getByRole('button', { name: 'Save Studio Wireless Headphones' }).click();
  await expect(
    page.getByRole('button', { name: 'Remove Studio Wireless Headphones from saved finds' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'View Studio Wireless Headphones' }).click();
  const save = page.locator('.detail-actions [data-save]');
  await expect(save).toHaveText('Saved');
  await expect(save).toHaveAttribute('aria-pressed', 'true');
  await save.click();
  await expect(save).toHaveText('Save');
  await expect(save).toHaveAttribute('aria-pressed', 'false');
  const wishlist = await page.request.get('/api/wishlist');
  expect(wishlist.ok()).toBeTruthy();
  expect(await wishlist.json()).toEqual([]);
  await save.click();
  await expect(save).toHaveText('Saved');
  await expect(page.locator('#toast')).not.toHaveClass(/visible/);
  await page.reload();
  await expect(save).toHaveText('Saved');
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.locator('#bag-count')).toHaveText('1');
  await page.getByRole('link', { name: 'Shopping bag' }).click();
  await expect(page.getByRole('heading', { name: 'Order summary' })).toBeVisible();
  await page.getByRole('link', { name: 'Continue to checkout' }).click();
  await page.getByLabel('Full name').fill('Browser Test');
  await page.getByLabel('Email address').fill('browser@example.test');
  await page.getByLabel('Shipping address').fill('100 Synthetic Road, Test City');
  await page.getByLabel('Payment outcome').selectOption('sandbox-decline');
  await page.getByRole('button', { name: 'Place sandbox order' }).click();
  await expect(page.locator('[data-form=checkout] .error')).toContainText('declined');
  await page.getByLabel('Payment outcome').selectOption('sandbox-card');
  await page.getByRole('button', { name: 'Place sandbox order' }).click();
  await expect(page.getByRole('heading', { name: /Order [A-F0-9]{8}/ })).toBeVisible();
  await expect(page.getByText('sandbox paid')).toBeVisible();
  if (testInfo.project.name !== 'webkit')
    await page.screenshot({
      caret: 'initial',
      path: `test-results/${testInfo.project.name}-order.png`,
      fullPage: true,
    });
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByText('sandbox refunded')).toBeVisible();
  expect(faults).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBeTruthy();
});

test('checkout summary keeps product details and prices readable at narrow widths', async ({
  page,
}) => {
  await page.goto('/shop');
  await page.getByRole('link', { name: 'View Studio Wireless Headphones' }).click();
  await page.getByRole('button', { name: 'Add to bag' }).click();
  await expect(page.locator('#bag-count')).toHaveText('1');
  await page.goto('/checkout');
  const summary = page.locator('#checkout-panel .summary');
  await expect(summary.locator('.cart-row')).toHaveCount(1);

  for (const width of [320, 375, 768, 900, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const fits = await summary.evaluate((element) => {
      const row = element.querySelector('.cart-row');
      const details = row.querySelector(':scope > div');
      const price = row.querySelector(':scope > strong');
      const detailsBox = details.getBoundingClientRect();
      const priceBox = price.getBoundingClientRect();
      return (
        details.scrollWidth <= details.clientWidth + 1 &&
        priceBox.top >= detailsBox.bottom - 1 &&
        element.scrollWidth <= element.clientWidth + 1 &&
        document.documentElement.scrollWidth <= window.innerWidth + 1
      );
    });
    expect(fits, `Order summary fits at ${width}px`).toBeTruthy();
  }
});

test('account, seller operations, product publishing and stock adjustment', async ({
  page,
}, testInfo) => {
  await page.goto('/account');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const form = page.locator('form[data-form="register"]');
  const suffix = testInfo.project.name + '-' + Date.now();
  await form.getByLabel('Full name').fill('Seller Test');
  await form.getByLabel('Email address').fill(`${suffix}@example.test`);
  await form.getByLabel('New password').fill('Browser-seller-secret-12');
  await form.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox.' })).toBeVisible();
  const code = await page.locator('[data-test-code]').textContent();
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Seller Test.' })).toBeVisible();
  await page.getByLabel('Shop name').fill(`Browser shop ${suffix}`);
  await page.getByRole('button', { name: 'Create shop' }).click();
  await page.getByRole('link', { name: 'Open operations' }).click();
  await expect(page.getByRole('heading', { name: 'Inventory' })).toBeVisible();
  await page.getByRole('tab', { name: 'Add product' }).click();
  const product = page.locator('form[data-form="product"]');
  await product.getByLabel('Product name').fill('Browser test mug');
  await product.getByLabel('Category').selectOption('Living');
  await product.getByLabel('Price in USD').fill('24.50');
  await product.getByLabel('Initial stock').fill('3');
  await product.getByLabel('Barcode').fill(`SKU-${suffix}`);
  await product.getByLabel('Product image').selectOption('mug');
  await product
    .getByLabel('Description')
    .fill('Synthetic browser test product with meaningful description.');
  await product.getByRole('button', { name: 'Publish product' }).click();
  await expect(
    page.locator('[data-section=inventory]').getByText('Browser test mug'),
  ).toBeVisible();
  await page.getByLabel('Stock adjustment for Browser test mug').fill('2');
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(page.getByRole('cell', { name: '5', exact: true })).toBeVisible();
  if (testInfo.project.name !== 'webkit')
    await page.screenshot({
      caret: 'initial',
      path: `test-results/${testInfo.project.name}-operations.png`,
      fullPage: true,
    });
  await page.getByRole('tab', { name: 'Warehouses' }).click();
  const warehouses = page.locator('[data-section=locations]');
  await warehouses.getByLabel('Location code').fill('NORTH');
  await warehouses.getByLabel('Location name').fill('North warehouse');
  await warehouses.getByRole('button', { name: 'Create location' }).click();
  await expect(warehouses.getByRole('cell', { name: 'North warehouse' })).toBeVisible();
  await page.getByRole('tab', { name: 'Barcode operations' }).click();
  const scanner = page.locator('[data-section=scans]');
  await scanner.getByLabel('Barcode', { exact: true }).fill('SKU-' + suffix);
  await scanner.getByLabel('Receiving quantity').fill('2');
  await scanner.getByRole('button', { name: 'Record scan' }).click();
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await expect(
    page.locator('[data-section=inventory]').getByRole('cell', { name: '7', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Media library' }).click();
  await page.locator('input[type=file]').setInputFiles('public/images/mug.jpg');
  await page.getByRole('button', { name: 'Upload for scanning' }).click();
  await expect(page.locator('[data-section=media]').getByText('mug.jpg')).toBeVisible();
  await expect
    .poll(
      async () => {
        await page.getByRole('button', { name: 'Refresh scan status' }).click();
        return page.locator('[data-section=media] .media-record .status').textContent();
      },
      { timeout: 15000 },
    )
    .toBe('approved');
  await page.getByRole('tab', { name: 'Inventory' }).click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('heading', { name: 'Edit Browser test mug' })).toBeVisible();
  const edit = page.locator('#edit-product form');
  await edit.getByLabel('Visibility').selectOption('false');
  await edit.getByRole('button', { name: 'Save product' }).click();
  await expect(page.locator('[data-section=inventory] td').getByText('Hidden', {exact:true})).toBeVisible();
  await page.goto('/shop?q=' + encodeURIComponent('SKU-' + suffix));
  await expect(page.getByText('No matches yet.')).toBeVisible();
});

test('comparison, variant data and public catalog state', async ({ page }) => {
  await page.goto('/shop');
  await page
    .locator('.product-card')
    .nth(0)
    .getByRole('button', { name: 'Compare', exact: true })
    .click();
  await page
    .locator('.product-card')
    .nth(1)
    .getByRole('button', { name: 'Compare', exact: true })
    .click();
  await page.getByRole('link', { name: 'Compare products' }).click();
  await expect(page.getByRole('heading', { name: 'Compare products.' })).toBeVisible();
  await expect(page.locator('.comparison-table')).toBeVisible();
  await expect(page.locator('.comparison-table thead img')).toHaveCount(2);
  await page.locator('.comparison-table').getByRole('button', { name: 'Remove' }).first().click();
  await expect(page.locator('.comparison-table thead img')).toHaveCount(1);
});
