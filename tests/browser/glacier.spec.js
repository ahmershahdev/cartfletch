import { test, expect } from './fixture.js';

test('glacier motion, day and night toggle, password visibility, strength and email reset', async ({
  page,
}, testInfo) => {
  const faults = [];
  page.on('pageerror', (error) => faults.push(error.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /Content Security Policy/.test(msg.text()))
      faults.push(msg.text());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const webgl = await page.evaluate(() =>
    Boolean(document.createElement('canvas').getContext('webgl2')),
  );
  if (webgl)
    await expect(page.locator('.glacier-3d')).toHaveClass(/is-rendered/, { timeout: 25000 });
  else await expect(page.locator('.hero-visual img')).toBeVisible();
  if (webgl)
    expect(
      await page.locator('#glacier-canvas').evaluate((c) => c.width > 0 && c.height > 0),
    ).toBeTruthy();
  if (testInfo.project.name !== 'webkit')
    await page.screenshot({
      caret: 'initial',
      path: `test-results/${testInfo.project.name}-glacier-home.png`,
    });
  await page.getByRole('button', {name:'Dark mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.goto('/shop');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('Sort by').selectOption('price');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('.product-card').first()).toContainText('Daybook Notebook');
  await page.goto('/account');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const suffix = `glacier-${testInfo.project.name}-${Date.now()}`;
  const email = `${suffix}@example.test`;
  const form = page.locator('form[data-form="register"]');
  await form.getByLabel('Full name').fill('Glacier Customer');
  await form.getByLabel('Email address').fill(email);
  await form.getByLabel('New password').fill('A-strong-browser-password-2026!');
  await expect(form.locator('.password-strength')).toHaveAttribute('data-level', '4');
  await form.getByRole('button', { name: 'Show password' }).click();
  await expect(form.getByLabel('New password')).toHaveAttribute('type', 'text');
  await form.getByRole('button', { name: 'Hide password' }).click();
  await expect(form.getByLabel('New password')).toHaveAttribute('type', 'password');
  await page.evaluate(() => window.scrollTo(0, 0));
  if (testInfo.project.name !== 'webkit')
    await page.screenshot({
      caret: 'initial',
      path: `test-results/${testInfo.project.name}-auth-dark.png`,
      fullPage: true,
    });
  await page.getByRole('button', {name:'Dark mode'}).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  if (testInfo.project.name !== 'webkit')
    await page.screenshot({
      caret: 'initial',
      path: `test-results/${testInfo.project.name}-auth.png`,
      fullPage: true,
    });
  await form.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Resend in/ })).toBeDisabled();
  const code = await page.locator('[data-test-code]').textContent();
  await page.getByLabel('Verification code').fill(code);
  await page.getByRole('button', { name: 'Verify email' }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Glacier Customer.' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send reset code' }).click();
  await expect(page.getByRole('heading', { name: 'Reset your password.' })).toBeVisible();
  const resetCode = await page.locator('[data-test-code]').textContent();
  await page.getByLabel('Verification code').fill(resetCode);
  await page.getByLabel('New password').fill('A-new-secure-password-2026!');
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back.' })).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('A-new-secure-password-2026!');
  await page.locator('form[data-form="login"]').getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Verification code').fill(await page.locator('[data-test-code]').textContent());
  await page.getByRole('button', {name:'Verify email'}).click();
  await expect(page.getByRole('heading', { name: 'Hello, Glacier Customer.' })).toBeVisible();
  expect(faults).toEqual([]);
});

test('adaptive CAPTCHA renders within the account form and requests v2 after low-score v3', async ({
  page,
}) => {
  await page.route('**/api/session', async (route) => {
    const response = await route.fetch();
    const result = await response.json();
    result.captcha = { mode: 'adaptive', v2SiteKey: 'synthetic-v2', v3SiteKey: 'synthetic-v3' };
    await route.fulfill({ response, json: result });
  });
  await page.route('https://www.google.com/recaptcha/api.js?render=explicit', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `let index=0;const widgets={};window.grecaptcha={ready:f=>f(),render:(node,opt)=>{const id=index++;widgets[id]={opt,token:''};const el=document.createElement('button');el.type='button';el.textContent=opt.size==='invisible'?'v3 badge':'Complete v2 challenge';el.addEventListener('click',()=>widgets[id].token='v2-proof');node.append(el);return id;},execute:async(id,opts)=>'v3-proof',getResponse:id=>widgets[id].token,reset:id=>{if(widgets[id])widgets[id].token='';}};`,
    }),
  );
  let clientVersion = '';
  await page.route('**/api/login', async (route) => {
    const data = route.request().postDataJSON();
    clientVersion = data.captchaVersion;
    if (clientVersion === 'v3')
      await route.fulfill({
        status: 403,
        json: { error: 'Complete additional verification.', code: 'CAPTCHA_CHALLENGE' },
      });
    else await route.fulfill({ status: 401, json: { error: 'Synthetic credentials rejected.' } });
  });
  await page.goto('/account');
  const form = page.locator('form[data-form="login"]');
  await expect(form.locator('.captcha-v3-widget')).toContainText('v3 badge');
  await form.getByLabel('Email address').fill('mock@example.test');
  await form.getByLabel('Password', { exact: true }).fill('Synthetic-password-2026!');
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(form.getByRole('button', { name: 'Complete v2 challenge' })).toBeVisible();
  expect(clientVersion).toBe('v3');
  const bounds = await form.locator('.captcha-slot').boundingBox(),
    submit = await form.getByRole('button', { name: 'Sign in' }).boundingBox();
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(submit.y);
  await form.getByRole('button', { name: 'Complete v2 challenge' }).click();
  await form.getByRole('button', { name: 'Sign in' }).click();
  await expect(form.locator('.error')).toContainText('Synthetic credentials rejected.');
  expect(clientVersion).toBe('v2');
});
