'use strict';
const $ = (selector, base = document) => base.querySelector(selector);
const $$ = (selector, base = document) => [...base.querySelectorAll(selector)];
// Namespace form controls so fields such as "name" and "title" cannot shadow DOM properties.
DOMPurify.addHook('uponSanitizeAttribute', (node, attribute) => {
  if (attribute.attrName === 'name' && ['INPUT', 'SELECT', 'TEXTAREA'].includes(node.nodeName))
    attribute.attrValue = 'cf-' + attribute.attrValue;
});
function fragment(markup) {
  return DOMPurify.sanitize(markup, {
    RETURN_DOM_FRAGMENT: true,
    USE_PROFILES: { html: true, svg: true },
    FORBID_TAGS: ['style', 'foreignObject'],
    FORBID_ATTR: ['style'],
  });
}
const html = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const money = (cents) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
const date = (value) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(
    new Date(value.replace(' ', 'T') + 'Z'),
  );
const icon = (name) =>
  `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${name === 'heart' ? '<path d="M20.5 9c0 4.2-8.5 9-8.5 9S3.5 13.2 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2Z"/>' : name === 'plus' ? '<path d="M12 5v14M5 12h14"/>' : '<path d="M4 12h15m-6-6 6 6-6 6"/>'}</svg>`;
let state,
  timer,
  coupon = location.pathname === '/cart' ? (new URLSearchParams(location.search).get('coupon') || '').slice(0,30) : '',
  queue = Promise.resolve(),
  operationsData,
  operationsTab = 'inventory',
  checkoutData = {},
  checkoutHold = null;
const panel = $('.dynamic-panel');
const appNonce = document.currentScript?.nonce;
let authMode = authModeFromUrl(),
  authChallenge = null,
  authEmail = '',
  challengeTimer,
  captchaLoader,
  captchaFallback = false;
const captchaWidgets = new WeakMap();
const captchaV3Widgets = new WeakMap();
function toast(message, error = false, visible = true) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('toast-error', error);
  el.classList.toggle('visible', visible);
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('visible'), 3300);
}
async function api(path, data, headers = {}) {
  const endpoint = new URL('/api' + path, location.origin);
  if (endpoint.origin !== location.origin || !endpoint.pathname.startsWith('/api/'))
    throw Error('Invalid API path.');
  const options = {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...headers },
  };
  if (data !== undefined) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.headers['X-CSRF-Token'] = state?.csrf || '';
    options.body = JSON.stringify(data);
  }
  let response;
  try {
    response = await fetch(endpoint, options);
  } catch {
    throw new Error('Connection lost. Reconnect and try again.');
  }
  if (!response.ok) {
    let result;
    try {
      result = await response.json();
    } catch {}
    const error = new Error(result?.error || 'Something went wrong. Try again.');
    error.code = result?.code;
    error.status = response.status;
    throw error;
  }
  return response.json();
}
async function getIdentity() {
  state = await api('/session');
  if (state.user && (panel?.id === 'team-panel' || (panel?.id === 'operations-panel' && state.user.role === 'admin'))) {
    const lock = () => {
      if (panel.id === 'team-panel') return lockDesk();
      panel.replaceChildren();
      location.replace(location.href);
    };
    setTimeout(lock, state.user.sessionRemainingMs);
    addEventListener('pageshow', (event) => {
      if (event.persisted) lock();
    });
  }
  updateHeader();
  return state;
}
const ready = getIdentity().catch((error) => {
  toast(error.message, true);
  throw error;
});
ready.catch(() => {});
const presence = $('[data-viewing]');
if (presence) {
  let pending;
  async function heartbeat() {
    const product=presence.dataset.viewing;
    if (document.hidden || pending===product) return;
    pending = product;
    try {
      await ready;
      if(product!==presence.dataset.viewing)return;
      const { count } = await api('/presence', { product });
      if(product!==presence.dataset.viewing)return;
      presence.hidden = !count;
      presence.textContent = count === 1 ? '1 viewing now (you)' : count + ' viewing now, including you';
    } catch {
      if(product===presence.dataset.viewing)presence.hidden=true;
    } finally {
      if(pending===product)pending=null;
    }
  }
  presence.addEventListener('variant',heartbeat);
  document.addEventListener('visibilitychange', heartbeat);
  setInterval(heartbeat, 12000);
  heartbeat();
}
function updateHeader() {
  if (!state) return;
  const initialAdd=$('[data-in-stock]');
  if(initialAdd){
    initialAdd.disabled=false;
    initialAdd.removeAttribute('data-in-stock');
  }
  if (panel?.id === 'team-panel') return;
  updateCompare();
  $('#bag-count').textContent = state.cart.count;
  $$('[data-save]').forEach((el) => {
    const saved = state.wishlist.includes(el.dataset.save);
    el.setAttribute('aria-pressed', String(saved));
    const label = el.querySelector('[data-save-label]');
    if (label) {
      label.textContent = saved ? 'Saved' : 'Save';
    } else if (el.dataset.saveName) {
      el.setAttribute(
        'aria-label',
        saved ? `Remove ${el.dataset.saveName} from saved finds` : `Save ${el.dataset.saveName}`,
      );
    }
  });
}
function mutation(task) {
  const result = queue.then(async () => {
    if (!state) {
      try {
        await ready;
      } catch {
        await getIdentity();
      }
    }
    return task();
  });
  queue = result.catch(() => {});
  return result;
}
function empty(title, description, href = '/shop', label = 'Explore the collection') {
  const art = {
    'cart-panel': 'bag',
    'checkout-panel': 'bag',
    'saved-panel': 'studio-06-2',
    'compare-panel': 'headphones',
    'orders-panel': 'studio-27-4',
    'operations-panel': 'studio-30-4',
  }[panel?.id];
  const shortcuts = {
    'cart-panel': [['/saved', 'Saved finds'], ['/offers', 'Current offers']],
    'checkout-panel': [['/cart', 'Review your bag'], ['/offers', 'Current offers']],
    'saved-panel': [['/collections', 'Browse collections'], ['/compare', 'Compare products']],
    'compare-panel': [['/saved', 'Saved finds'], ['/collections', 'Browse collections']],
    'orders-panel': [['/account', 'Your account'], ['/support', 'Ask about an order']],
    'operations-panel': [['/terms#sellers', 'Seller guidelines'], ['/support', 'Contact support']],
  }[panel?.id];
  return `<div class="empty${art ? ' illustrated' : ''}">
    ${art ? `<img src="/images/${art}.jpg" width="410" height="410" alt="">` : ''}
    <div><h2>${html(title)}</h2><p>${html(description)}</p>
      <a class="button" href="${html(href)}">${html(label)} ${icon('arrow')}</a></div>
    ${shortcuts ? `<nav aria-label="Related pages">${shortcuts.map(([url, text]) =>
      `<a href="${url}">${text} ${icon('arrow')}</a>`).join('')}</nav>` : ''}
  </div>`;
}
function errorPanel(error) {
  if (panel)
    panel.replaceChildren(fragment(`<div class="empty"><h2>Unable to load.</h2><p>${html(error.message)}</p><button class="button" data-retry>Try again</button></div>`));
}
function renderCard(p) {
  return `<article class="product-card"><div class="product-picture"><a href="/product/${html(p.id)}" aria-label="View ${html(p.name)}"><img src="/images/${html(p.image)}.jpg" alt="${html(p.name)}" width="440" height="440" loading="lazy"></a><button class="save-icon icon-button" data-save="${html(p.id)}" data-save-name="${html(p.name)}" aria-pressed="true" aria-label="Remove ${html(p.name)} from saved finds">${icon('heart')}</button></div><div class="card-meta"><p class="seller-name">${html(p.seller)}</p><h3><a href="/product/${html(p.id)}">${html(p.name)}</a></h3><div class="chips"></div><p class="price">${money(p.price)}</p><button type="button" class="compare-link" data-compare="${html(p.id)}" aria-pressed="false">Compare</button><button class="quick-add" data-add="${html(p.id)}" aria-label="Add ${html(p.name)} to bag" ${p.stock ? '' : 'disabled'}>${icon('plus')}</button></div></article>`;
}
function priceSummary(cart, showCoupon = true) {
  return `<div class="summary-row"><span>Subtotal</span><strong>${money(cart.subtotal)}</strong></div><div class="summary-row"><span>Shipping</span><strong>${cart.shipping ? money(cart.shipping) : 'Free'}</strong></div>${cart.discount ? `<div class="summary-row"><span>Discount</span><strong>−${money(cart.discount)}</strong></div>` : ''}<div class="summary-row"><span>Demo tax (5%)</span><strong>${money(cart.tax || 0)}</strong></div>${cart.couponError ? `<p class="error">${html(cart.couponError)}</p>` : ''}${showCoupon ? `<form class="inline-form" data-form="coupon"><input aria-label="Promo code" name="coupon" placeholder="Promo code" value="${html(coupon)}" maxlength="30"><button class="outline-button" type="submit">Apply</button></form><a href="/offers" class="text-link">Browse offers</a>` : ''}<div class="summary-row total"><span>Total</span><strong>${money(cart.total)}</strong></div>`;
}
function cartItems(items, editable = true) {
  return items
    .map(
      (p) =>
        `<article class="cart-row"><a href="/product/${html(p.id)}"><img src="/images/${html(p.image)}.jpg" width="95" height="95" alt="${html(p.name)}"></a><div><p class="seller-name">${html(p.seller)}</p><h3><a href="/product/${html(p.id)}">${html(p.name)}</a></h3><p class="price">${money(p.price)} each</p>${editable ? `<div class="row-actions"><div class="quantity"><button data-quantity="${html(p.id)}" data-value="${p.qty - 1}" data-expected="${p.qty}" aria-label="Decrease quantity">−</button><span>${p.qty}</span><button data-quantity="${html(p.id)}" data-value="${p.qty + 1}" data-expected="${p.qty}" aria-label="Increase quantity" ${p.qty >= p.stock || p.qty >= 99 ? 'disabled' : ''}>+</button></div><button class="small-link" data-quantity="${html(p.id)}" data-value="0" data-expected="${p.qty}">Remove</button></div>${p.qty > p.stock || !p.active ? '<p class="error">Quantity unavailable. Adjust before checkout.</p>' : ''}` : `<p class="muted">Quantity ${p.qty}</p>`}</div><strong>${money(p.price * p.qty)}</strong></article>`,
    )
    .join('');
}
async function renderCart() {
  const cart = await api('/cart?coupon=' + encodeURIComponent(coupon));
  state.cart = cart;
  updateHeader();
  panel.replaceChildren(fragment(cart.items.length
    ? `<div class="content-columns"><div class="panel">${cartItems(cart.items)}</div><aside class="panel summary"><h2>Order summary</h2>${priceSummary(cart)}<a class="button full" href="/checkout${coupon ? '?coupon=' + encodeURIComponent(coupon) : ''}">Continue to checkout ${icon('arrow')}</a><p class="form-note">Free shipping on orders of $100 or more.</p></aside></div>`
    : empty('Your bag is empty.', 'Add a design to see delivery, discounts and the order total here.')));
}
async function renderCheckout() {
  coupon = new URLSearchParams(location.search).get('coupon') || coupon;
  const cart = await api('/cart?coupon=' + encodeURIComponent(coupon));
  state.cart = cart;
  updateHeader();
  if (!cart.items.length) {
    panel.replaceChildren(fragment(empty('Nothing to check out.', 'Add something to your bag first.')));
    return;
  }
  checkoutHold = null;
  if (!cart.couponError && cart.items.every((p) => p.active && p.qty <= p.stock)) {
    try {
      checkoutHold = await api('/cart/reserve', { coupon, revision: cart.revision });
    } catch (error) {
      toast(error.message, true);
    }
  }
  const user = state.user;
  panel.replaceChildren(fragment(`<div class="content-columns"><div class="panel"><h2>Shipping details</h2><form class="form" data-form="checkout"><label>Full name<input name="name" placeholder="Jane Smith" autocomplete="name" value="${html(checkoutData.name || user?.name || '')}" required maxlength="100"></label><label>Email address<input name="email" type="email" autocomplete="email" placeholder="you@example.com" value="${html(checkoutData.email || user?.email || '')}" required maxlength="254"></label><label>Shipping address<textarea name="address" autocomplete="street-address" placeholder="Street, city, state, postal code and country" required minlength="8" maxlength="500">${html(checkoutData.address || '')}</textarea></label><label>Promo code (optional)<input name="coupon" placeholder="FLETCH10" maxlength="30" value="${html(coupon)}"></label><div class="ticket"><h3>Sandbox payment</h3><p>Orders are simulated. No payment details or real money are collected.</p><label>Payment outcome<select name="paymentMethod"><option value="sandbox-card">Successful sandbox card</option><option value="sandbox-decline" ${checkoutData.paymentMethod === 'sandbox-decline' ? 'selected' : ''}>Simulate declined card</option></select></label>${checkoutHold ? `<p class="form-note">Stock reserved until ${html(new Date(checkoutHold.expiresAt).toLocaleTimeString())}.</p>` : ''}</div><p class="error" role="alert"></p><button class="button full" type="submit" ${cart.items.some((p) => !p.active || p.qty > p.stock) ? 'disabled' : ''}>Place sandbox order ${money(cart.total)} ${icon('arrow')}</button></form></div><aside class="panel summary"><h2>Order summary</h2>${cartItems(cart.items, false)}${priceSummary(cart, false)}</aside></div>`));
  if(user)addressPicker().catch(e=>toast(e.message,true));
}
const eyeIcon =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/><path class="eye-slash" d="M4 4l16 16"/></svg>';
function passwordField(id, newPassword = false) {
  return `<div class="field-group"><label for="${id}">${newPassword ? 'New password' : 'Password'}</label><div class="password-control"><input id="${id}" name="password" type="password" autocomplete="${newPassword ? 'new-password' : 'current-password'}" placeholder="${newPassword ? 'At least 12 characters' : 'Enter your password'}" maxlength="128" ${newPassword ? 'minlength="12" data-strength' : ''} required><button class="password-toggle" type="button" data-password-toggle="${id}" aria-controls="${id}" aria-label="Show password" aria-pressed="false">${eyeIcon}</button></div>${newPassword ? '<div class="password-strength" data-level="0" aria-live="polite" aria-atomic="true"><div class="strength-track" aria-hidden="true"><span></span><span></span><span></span><span></span></div><span class="strength-label">Use a unique password of 12 or more characters.</span></div>' : ''}</div>`;
}
function honeypot() {
  return '<div class="honeypot" aria-hidden="true"><label>Leave this field empty<input name="website" tabindex="-1" autocomplete="off" value=""></label></div>';
}
function captchaSlot() {
  return state?.captcha?.mode !== 'off'
    ? '<div class="captcha-slot"><div class="captcha-v3-widget" hidden></div><div class="captcha-widget" hidden></div><p class="captcha-message" aria-live="polite"></p></div>'
    : '';
}
function authForm(mode) {
  const register = mode === 'register',
    reset = mode === 'reset';
  return `<form class="form auth-form" data-form="${reset ? 'password-reset' : mode}">${register ? '<label>Full name<input name="name" autocomplete="name" placeholder="Jane Smith" maxlength="70" required></label>' : ''}<label>Email address<input name="email" type="email" autocomplete="email" placeholder="you@example.com" maxlength="254" value="${html(authEmail)}" required></label>${reset ? '' : passwordField('auth-password', register)}${mode === 'login' ? '<details class="auth-mfa"><summary>Use an authenticator or recovery code</summary><label>Authenticator or recovery code<input name="code" placeholder="Authenticator or recovery code" maxlength="16" autocomplete="one-time-code"></label></details><button class="auth-link forgot-link" type="button" data-auth-mode="reset">Forgot password?</button>' : ''}${honeypot()}${captchaSlot()}<p class="error" role="alert"></p><button class="button full auth-submit" type="submit">${register ? 'Create account' : reset ? 'Send reset code' : 'Sign in'} ${icon('arrow')}</button></form>`;
}
function renderVerification() {
  const challenge = authChallenge,
    reset = challenge.purpose === 'reset';
  return `<div class="verification-step"><button class="auth-link back-link" type="button" data-auth-mode="${reset ? 'reset' : 'login'}">← Back</button><h2>${reset ? 'Reset your password.' : 'Check your inbox.'}</h2><p class="auth-description">${reset ? 'Enter the six-digit code and choose a new password.' : 'Enter the six-digit verification code sent to'} ${reset ? '' : `<strong>${html(authEmail)}</strong>.`} Code expires in 10 minutes and can only be used once.</p>${challenge.delivery === 'sandbox' ? `<p class="sandbox-note">Sandbox email delivery: check the local <strong>runtime/mail</strong> folder.${challenge.testCode ? ` Test code: <code data-test-code>${html(challenge.testCode)}</code>` : ''}</p>` : ''}<form class="form auth-form" data-form="${reset ? 'password-confirm' : 'email-verify'}"><label>Verification code<input class="otp-input" name="code" inputmode="numeric" autocomplete="one-time-code" placeholder="000000" pattern="[0-9]{6}" maxlength="6" required></label>${reset ? passwordField('reset-password', true) : ''}<p class="error" role="alert"></p><button class="button full" type="submit">${reset ? 'Reset password' : 'Verify email'} ${icon('arrow')}</button></form><form class="form resend-form" data-form="email-resend">${honeypot()}${captchaSlot()}<p class="error" role="alert"></p><button type="submit" class="auth-link" id="resend-code">Resend code</button></form><p class="expiry-label" id="code-expiry"></p></div>`;
}
function updateChallengeTimer() {
  clearInterval(challengeTimer);
  if (!authChallenge) return;
  const update = () => {
    const button = $('#resend-code'),
      label = $('#code-expiry');
    if (!button || !label) {
      clearInterval(challengeTimer);
      return;
    }
    const wait = Math.max(0, Math.ceil((authChallenge.resendAt - Date.now()) / 1000)),
      remaining = Math.max(0, Math.ceil((authChallenge.expiresAt - Date.now()) / 1000));
    button.disabled = wait > 0;
    button.textContent = wait ? `Resend in ${wait}s` : 'Resend code';
    label.textContent = remaining
      ? `Code expires in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
      : 'Code expired. Request a new one.';
  };
  update();
  challengeTimer = setInterval(update, 1000);
}
function loadCaptcha() {
  if (captchaLoader) return captchaLoader;
  if (window.grecaptcha?.render) return Promise.resolve(window.grecaptcha);
  captchaLoader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.google.com/recaptcha/api.js?render=explicit';
    script.async = true;
    if (appNonce) script.nonce = appNonce;
    const timeout = setTimeout(
      () => reject(new Error('Human verification could not load. Retry shortly.')),
      12000,
    );
    script.onload = () => {
      if (!window.grecaptcha) {
        clearTimeout(timeout);
        reject(new Error('Human verification could not load.'));
        return;
      }
      grecaptcha.ready(() => {
        clearTimeout(timeout);
        resolve(window.grecaptcha);
      });
    };
    script.onerror = () => {
      clearTimeout(timeout);
      reject(new Error('Human verification could not load. Retry shortly.'));
    };
    document.head.append(script);
  }).catch((error) => {
    captchaLoader = null;
    throw error;
  });
  return captchaLoader;
}
async function mountCaptcha(form) {
  const mode = state?.captcha?.mode;
  if (!mode || mode === 'off' || !form) return;
  const slot = $('.captcha-slot', form);
  if (!slot) return;
  const dark =
    document.documentElement.dataset.theme === 'dark';
  try {
    const recaptcha = await loadCaptcha();
    if (!form.isConnected) return;
    const needV2 = mode === 'v2' || (mode === 'adaptive' && captchaFallback);
    if (needV2) {
      $('.captcha-v3-widget', slot).hidden = true;
      $('.captcha-widget', slot).hidden = false;
      if (!captchaWidgets.has(form)) {
        const widget = recaptcha.render($('.captcha-widget', slot), {
          sitekey: state.captcha.v2SiteKey,
          theme: dark ? 'dark' : 'light',
          size: slot.clientWidth < 304 ? 'compact' : 'normal',
        });
        captchaWidgets.set(form, widget);
      }
      $('.captcha-message', slot).textContent = 'Complete the security check to continue.';
    } else if (!captchaV3Widgets.has(form)) {
      $('.captcha-v3-widget', slot).hidden = false;
      $('.captcha-widget', slot).hidden = true;
      const widget = recaptcha.render($('.captcha-v3-widget', slot), {
        sitekey: state.captcha.v3SiteKey,
        theme: dark ? 'dark' : 'light',
        size: 'invisible',
        badge: 'inline',
      });
      captchaV3Widgets.set(form, widget);
      $('.captcha-message', slot).textContent = 'Protected by Google reCAPTCHA.';
    }
  } catch (error) {
    $('.captcha-message', slot).textContent = error.message;
  }
}
async function captchaPayload(form, action) {
  const mode = state.captcha?.mode || 'off';
  if (mode === 'off') return {};
  const recaptcha = await loadCaptcha();
  await mountCaptcha(form);
  if (mode === 'v2' || (mode === 'adaptive' && captchaFallback)) {
    const widget = captchaWidgets.get(form);
    const token = widget === undefined ? '' : recaptcha.getResponse(widget);
    if (!token) throw new Error('Complete the human verification before submitting.');
    return { captchaVersion: 'v2', captchaToken: token };
  }
  const widget = captchaV3Widgets.get(form);
  if (widget === undefined)
    throw new Error('Human verification is unavailable. Try again shortly.');
  const token = await recaptcha.execute(widget, { action });
  return { captchaVersion: 'v3', captchaToken: token };
}
async function sendAuth(form, path, data, action) {
  try {
    return await api(path, { ...data, ...(await captchaPayload(form, action)) });
  } catch (error) {
    if (error.code === 'CAPTCHA_CHALLENGE') {
      captchaFallback = true;
      await mountCaptcha(form);
    }
    if (error.code === 'MFA_REQUIRED') {
      const factor = $('.auth-mfa', form);
      if (factor) {
        factor.open = true;
        $('input[name="cf-code"]', factor)?.focus();
      }
    }
    throw error;
  } finally {
    const widget = captchaWidgets.get(form);
    if (form.isConnected && widget !== undefined && window.grecaptcha) {
      try {
        grecaptcha.reset(widget);
      } catch {}
    }
  }
}
function authModeFromUrl() {
  const mode = new URLSearchParams(location.search).get('mode');
  return mode === 'register' || mode === 'reset' ? mode : 'login';
}
function switchAuthMode(mode, record) {
  if (state?.user || !$('.auth-layout', panel)) return;
  if (!authChallenge && mode === authMode) return;
  authEmail = $('input[name=cf-email]', panel)?.value?.trim() || authEmail;
  authMode = mode;
  authChallenge = null;
  captchaFallback = false;
  clearInterval(challengeTimer);
  const url = mode === 'login' ? '/account' : '/account?mode=' + mode;
  if (record && location.pathname + location.search !== url) history.pushState(null, '', url);
  renderAccount();
}
if (panel?.id === 'account-panel') {
  addEventListener('popstate', () => switchAuthMode(authModeFromUrl(), false));
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href]');
    if (
      !link ||
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      state?.user ||
      link.origin !== location.origin ||
      link.pathname !== '/account' ||
      link.hash ||
      link.target
    )
      return;
    event.preventDefault();
    const mode = new URL(link.href).searchParams.get('mode');
    switchAuthMode(mode === 'register' || mode === 'reset' ? mode : 'login', true);
  });
}
function authFields() {
  const reset = authMode === 'reset',
    register = authMode === 'register';
  const title = register ? 'Make it yours.' : reset ? 'Forgot your password?' : 'Welcome back.';
  const intro = register
    ? 'Save your favorite pieces, collect offers and track every order.'
    : reset
      ? 'We will send a one-time code to your email address.'
      : 'Enter your details. We’ll email you a one-time sign-in code.';
  return `<h2 tabindex="-1">${title}</h2><p class="auth-description">${intro}</p>
    ${authForm(authMode)}
    ${register ? '<p class="auth-terms">Review the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>' : ''}
    ${reset ? '<button class="auth-link" type="button" data-auth-mode="login">Return to sign in</button>' : ''}`;
}
let authResize;
function renderAuthStep() {
  const initial = !$('.auth-layout', panel);
  if (initial) {
    panel.replaceChildren(
      fragment(`<div class="auth-layout account-entry">
      <div class="auth-visual" aria-hidden="true">
        <span>Fieldwork &nbsp; / &nbsp; Lighting</span>
        <img data-art="login" src="/images/halo-1.webp" alt="" width="1120" height="1120">
        <img data-art="register" src="/images/halo-6.webp" alt="" width="1120" height="1120">
        <img data-art="reset" src="/images/halo-3.webp" alt="" width="1120" height="1120">
        <div>Halo Dome<small></small></div>
      </div>
      <div class="panel auth-panel"><div class="auth-content">
        <div class="auth-tabs">
          <button type="button" data-auth-mode="login">Sign in</button>
          <button type="button" data-auth-mode="register">Create account</button>
        </div>
        <div class="auth-step"></div>
      </div></div></div>`),
    );
  }
  const layout = $('.auth-layout', panel),
    step = $('.auth-step', layout),
    tabs = $('.auth-tabs', layout);
  const height = layout.getBoundingClientRect().height;
  const previous = layout.dataset.mode;
  authResize?.cancel();
  layout.dataset.mode = authMode;
  $('.auth-visual small', layout).textContent =
    { register: 'Burgundy', reset: 'Jade', login: 'Cobalt' }[authMode] + ' edition';
  for (const image of $$('[data-art]', layout))
    image.classList.toggle('current', image.dataset.art === authMode);
  tabs.hidden = !!authChallenge || authMode === 'reset';
  for (const button of $$('button', tabs))
    button.setAttribute('aria-pressed', String(button.dataset.authMode === authMode));
  step.replaceChildren(fragment(authChallenge ? renderVerification() : authFields()));
  if (initial) return;
  if (!reduceMotion.matches) {
    const next = layout.getBoundingClientRect().height;
    const timing = { duration: 290, easing: 'cubic-bezier(.2,.8,.2,1)' };
    if (height !== next)
      authResize = layout.animate([{ height: height + 'px' }, { height: next + 'px' }], timing);
    step.getAnimations().forEach((animation) => animation.cancel());
    step.animate(
      [
        { opacity: 0.2, transform: 'translateX(' + (previous === 'register' ? -12 : 12) + 'px)' },
        { opacity: 1, transform: 'none' },
      ],
      timing,
    );
  }
  const heading = $('h2', step);
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  if (heading.getBoundingClientRect().top < $('.site-header').getBoundingClientRect().bottom) {
    panel.scrollIntoView({ block: 'start', behavior: reduceMotion.matches ? 'instant' : 'smooth' });
  }
}
function securityControls(user, compact = false) {
  return `<div class="${compact ? 'security-setup' : 'panel'}" id="security">${compact ? '' : '<h2>Account security</h2>'}${user.mfa ? `<p class="form-note">Your authenticator is enabled. Confirm your password and a fresh code to turn it off.</p><form class="form" data-form="mfa-disable">${passwordField('mfa-disable-password')}<label>Authenticator or recovery code<input name="code" placeholder="Authenticator or recovery code" maxlength="16" required></label><p class="error"></p><button class="outline-button">Disable authenticator</button></form>` : `<p class="form-note">Add a second sign-in factor using your authenticator app.</p><form class="form" data-form="mfa-start">${passwordField('mfa-start-password')}<p class="error"></p><button class="outline-button">Set up authenticator</button></form><div id="mfa-setup"></div>`}</div>`;
}
function renderAccount() {
  if(panel?.id === "team-panel") { if(adminView==="security") renderTeam().catch(errorPanel); return; }
  if (window.grecaptcha)
    for (const form of $$('form', panel)) {
      const widget = captchaWidgets.get(form);
      if (widget !== undefined)
        try {
          grecaptcha.reset(widget);
        } catch {}
      const invisible = captchaV3Widgets.get(form);
      if (invisible !== undefined)
        try {
          grecaptcha.reset(invisible);
        } catch {}
    }
  const user = state.user;
  if (!user) {
    renderAuthStep();
    void mountCaptcha(
      $(
        '.auth-form[data-form="login"],.auth-form[data-form="register"],.auth-form[data-form="password-reset"],.resend-form',
      ),
    );
    updateChallengeTimer();
    return;
  }
  if (user.restricted) {
    void renderRestricted();
    return;
  }
  panel.replaceChildren(fragment(`<div class="content-columns member-overview"><div class="panel"><h2>Hello, ${html(user.name)}.</h2><p class="muted">${html(user.email)}</p><div class="stack">${(state.invitations || []).map((invite) => `<article class="ticket"><h3>Workspace invitation</h3><p>Join ${html(invite.seller)} as ${html(invite.role)}.</p><button class="button" data-invite="${html(invite.id)}">Accept invitation</button></article>`).join('')}<a class="button full" href="/orders">Your orders ${icon('arrow')}</a><a class="outline-button full" href="/saved">Saved finds</a><a class="outline-button full" href="/notifications">Notifications${state.unread ? ` (${state.unread})` : ''}</a><a class="outline-button full" href="/support">Support requests</a>${user.role !== 'shopper' ? '<a href="/operations" class="button full">Open operations →</a>' : ''}<button class="outline-button full" data-logout>Sign out</button></div></div>${securityControls(user)}${user.role === 'shopper' ? `<div id="seller" class="panel"><h2>Become a seller.</h2><p class="form-note">Your workspace opens immediately. New listings stay private until your shop is approved.</p><form class="form" data-form="seller"><label>Shop name<input name="name" placeholder="Your shop name" minlength="3" maxlength="60" required></label><p class="error"></p><button class="button" type="submit">Create shop ${icon('arrow')}</button></form></div>` : `<div class="panel"><h2>Workspace access</h2><p>${html(user.seller || 'Platform')} · ${html(user.role)}</p><p class="form-note">Access is scoped to your assigned role.</p></div>`}</div><div id="workspace"></div><div id="privacy"><div id="account-extras"></div></div>`));
  renderWorkspace().catch(e=>toast(e.message,true));
  renderAccountExtras().catch((e) => toast(e.message, true));
}
async function renderSaved() {
  const items = await api('/wishlist');
  panel.replaceChildren(fragment(items.length
    ? `<div class="product-grid saved-grid">${items.map(renderCard).join('')}</div>`
    : empty('Save what you love.', 'Tap the heart on any product to keep it here.')));
  const rec = await api('/recommendations');
  if (rec.products.length)
    panel.append(fragment(`<section class="recommendations"><h2>${rec.personalized ? 'Picked for you' : 'More to discover'}.</h2><div class="product-grid">${rec.products.map(renderCard).join('')}</div></section>`));
  updateHeader();
}
async function renderOrders() {
  const orders = await api('/orders');
  panel.replaceChildren(fragment(orders.length
    ? `<div class="order-list">${orders.map((o) => `<a class="order-card" href="/orders/${html(o.id)}"><div><p>${html(date(o.created))}</p><h3>Order ${html(o.id.slice(0, 8).toUpperCase())}</h3><p>${money(o.total)}</p></div><span class="status">${html(o.status)}</span>${icon('arrow')}</a>`).join('')}</div>`
    : empty('No orders yet.', 'Your orders will appear here after checkout.')));
}
async function renderOrder() {
  const id = location.pathname.split('/').pop(),
    o = await api('/orders/' + encodeURIComponent(id));
  panel.replaceChildren(fragment(`<div class="content-columns"><div class="order-detail"><div class="panel"><h2>Order ${html(o.id.slice(0, 8).toUpperCase())}</h2><div class="order-line-info"><p class="muted">Placed ${html(date(o.created))}</p><span class="status">${html(o.status)}</span></div>${o.items
    .map((p) => {
      const existing = o.returns.find((r) => r.product === p.product);
      return `<article class="cart-row"><a href="/product/${html(p.product)}"><img src="/images/${html(p.image)}.jpg" alt="${html(p.name)}" width="95" height="95"></a><div><p class="seller-name">${html(p.seller)}</p><h3>${html(p.name)}</h3><p>Quantity ${p.qty} · ${html(p.status)}</p>${existing ? `<p class="muted">Return ${html(existing.status)}</p>` : ''}</div><strong>${money(p.qty * p.price)}</strong></article>${p.status === 'delivered' && !existing ? `<form class="form ticket" data-form="return" data-id="${html(id)}" data-product="${html(p.product)}"><h3>Request a return</h3><label>Quantity<input name="qty" type="number" value="1" min="1" max="${p.qty}" required></label><label>Reason<textarea name="reason" placeholder="Tell us why you're returning this item" required minlength="5" maxlength="500"></textarea></label><p class="error"></p><button class="outline-button">Request return</button></form>` : ''}${p.status === 'delivered' && state.user ? `<form class="form ticket" data-form="review" data-product="${html(p.product)}"><h3>Write a verified review</h3><label>Rating<select name="rating"><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Fair</option><option value="2">2 — Poor</option><option value="1">1 — Very poor</option></select></label><label>Review<textarea name="body" placeholder="Share your experience with this product" minlength="5" maxlength="1000" required></textarea></label><p class="error"></p><button class="outline-button">Publish review</button></form>` : ''}`;
    })
    .join(
      '',
    )}</div><div class="panel"><h2>Delivery</h2><p>${html(o.name)}</p><p>${html(o.address)}</p><p class="muted">${html(o.email)}</p></div>${shipmentPanels(o)}</div><aside class="panel summary"><h2>Payment summary</h2>${priceSummary(o, false)}<p class="form-note">${html(o.payment.replaceAll('-', ' '))}</p>${o.refunded ? `<div class="summary-row"><span>Refunded</span><strong>${money(o.refunded)}</strong></div>` : ''}${o.status === 'confirmed' && o.items.every((p) => p.status === 'confirmed') ? `<button class="outline-button full" data-cancel="${html(o.id)}">Cancel order</button>` : ''}<a class="button full" href="/support">Get help with order</a></aside></div>`));
}
async function renderSupport() {
  const tickets = await api('/tickets');
  panel.replaceChildren(fragment(`<div class="content-columns"><div class="panel"><h2>Send a request</h2><form class="form" data-form="ticket"><label>Subject<input name="subject" placeholder="How can we help?" maxlength="100" required></label><label>Message<textarea name="message" placeholder="Tell us what happened, including an order number if relevant" minlength="10" maxlength="2000" required></textarea></label><p class="error"></p><button class="button" type="submit">Send request ${icon('arrow')}</button></form></div><div class="panel"><h2>Your requests</h2>${tickets.length ? `<div class="stack">${tickets.map((t) => `<article class="ticket"><h3>${html(t.subject)}</h3><span class="status">${html(t.status)}</span><p>${html(t.message)}</p>${t.response ? `<p class="response">${html(t.response)}</p>` : ''}</article>`).join('')}</div>` : '<p class="muted">No support requests yet. Send a message and your conversation will appear here.</p><a class="text-link" href="/faq">Browse questions →</a>'}</div></div>`));
}
const productImages = [
  'headphones',
  'bag',
  'lamp',
  'mug',
  'watch',
  'chair',
  'shoes',
  'speaker',
  'sunglasses',
  'camera',
  'plant',
  'notebook',
];
function productForm(p = {}) {
  return `<form class="form" data-form="product" ${p.id ? `data-id="${html(p.id)}" data-version="${p.version}"` : ''}><label>Product name<input name="name" placeholder="Studio Wireless Headphones" value="${html(p.name || '')}" required maxlength="100"></label><label>Category<select name="category">${['Technology', 'Living', 'Style', 'Everyday'].map((c) => `<option ${p.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>${state.user.role === 'admin' ? `<label>Seller<input name="seller" placeholder="Shop name" value="${html(p.seller || '')}" required></label>` : ''}<label>Price in USD<input type="number" name="price" placeholder="49.99" min="0.01" max="100000" step="0.01" value="${p.price ? (p.price / 100).toFixed(2) : ''}" required></label>${!p.id ? '<label>Initial stock<input type="number" name="stock" placeholder="10" value="0" min="0" max="99999" required></label>' : ''}<label>Barcode<input name="barcode" placeholder="Product barcode or SKU" value="${html(p.barcode || '')}" ${p.id ? 'readonly' : ''} pattern="[A-Za-z0-9-]+" maxlength="50" required></label><label>Variant group<input name="variantGroup" value="${html(p.variant_group || '')}" placeholder="e.g. studio-headphones" maxlength="60"></label>${['color', 'size', 'material'].map((k) => `<label class="capitalize">${k}<input name="${k}" value="${html(JSON.parse(p.attributes_json || '{}')[k] || '')}" placeholder="Enter ${k} if applicable" maxlength="60"></label>`).join('')}<label>Product image<select name="image">${[...productImages, ...(operationsData?.media || []).filter((m) => m.status === 'approved' && (!p.seller || p.seller === m.seller)).map((m) => m.id)].map((i) => `<option value="${i}" ${p.image === i ? 'selected' : ''}>${i}</option>`).join('')}</select></label><label>Description<textarea name="description" placeholder="Describe materials, qualities and use" minlength="10" maxlength="1000" required>${html(p.description || '')}</textarea></label>${p.id ? `<label>Visibility<select name="active"><option value="true" ${p.active||p.queued ? 'selected' : ''}>Publish when approved</option><option value="false" ${!p.active&&!p.queued ? 'selected' : ''}>Hidden</option></select></label>` : ''}<p class="error"></p><button class="button">${p.id ? 'Save product' : 'Publish product'}</button></form>`;
}
function tab(name, label, visible = true) {
  return visible
    ? `<button role="tab" type="button" data-tab="${name}" class="${operationsTab === name ? 'active' : ''}" aria-selected="${operationsTab === name}">${label}</button>`
    : '';
}
let operationsRequest = 0;
async function renderOperations() {
  const target = panel.id === 'team-panel' ? $('#owner-workspace') : panel;
  if (!target) return;
  const request = ++operationsRequest;
  const user = state.user;
  if (!user || user.role === 'shopper') {
    panel.replaceChildren(fragment(empty(
      'Operations access required.',
      'Sign in with an authorized seller or operations account.',
      '/account',
      'Go to account',
    )));
    return;
  }
  const d = await api('/operations');
  if (!target.isConnected || request !== operationsRequest) return;
  operationsData = d;
  const commerce = ['admin', 'seller', 'staff', 'stock', 'fulfillment'].includes(user.role),
    edit = ['admin', 'seller'].includes(user.role),
    stock = ['admin', 'seller', 'stock'].includes(user.role),
    fulfill = ['admin', 'seller', 'staff', 'fulfillment'].includes(user.role),
    support = ['admin', 'support'].includes(user.role),
    moderate = ['admin', 'moderator'].includes(user.role);
  const extras = enterpriseTabs(user);
  const tabs = [
    ...(commerce ? ['inventory', 'orders'] : []),
    ...(edit ? ['product', 'staff'] : []),
    ...(support ? ['tickets', 'returns'] : []),
    ...(moderate ? ['reviews'] : []),
    ...(user.role === 'admin' ? ['audit'] : []),
    ...extras.map((x) => x[0]),
  ];
  if (!tabs.includes(operationsTab)) operationsTab = tabs[0];
  target.replaceChildren(fragment(`<div class="page-heading"><p>${html(user.seller || 'Platform workspace')} · ${html(user.role)}</p>${d.vendorStatus && d.vendorStatus!=='approved'?`<p>Shop status · ${html(d.vendorStatus)}. Listings stay private until approval.</p>`:''}</div>${
    commerce
      ? `<div class="metric-grid">${[
          ['Products', d.metrics.products],
          ['Units in stock', d.metrics.units],
          ['Orders', d.metrics.orders],
          ['Gross sales', money(d.metrics.revenue)],
        ]
          .map(
            ([label, value]) =>
              `<div class="metric"><p>${label}</p><strong>${value}</strong></div>`,
          )
          .join('')}</div>`
      : ''
  }${panel.id === 'team-panel' ? ownerToolPicker(tabs,extras) : `<div class="ops-tabs" role="tablist" aria-label="Operations">${tab('inventory', 'Inventory', commerce)}${tab('orders', 'Fulfillment', commerce)}${tab('product', 'Add product', edit)}${tab('staff', 'Team access', edit)}${tab('tickets', 'Support', support)}${tab('returns', 'Returns', support)}${tab('reviews', 'Moderation', moderate)}${tab('audit', 'Audit', user.role === 'admin')}${extras.map((x) => tab(...x)).join('')}</div>`}${
    commerce
      ? `<section class="ops-section" data-section="inventory" ${operationsTab === 'inventory' ? '' : 'hidden'}><div class="panel"><h2>Inventory</h2><label class="search-field"><input id="stock-search" placeholder="Search product or scan barcode" aria-label="Filter inventory"></label><div class="table-wrap"><table><thead><tr><th>Product</th><th>Barcode</th><th>Price</th><th>Stock</th>${stock ? '<th>Adjust units</th>' : ''}${edit ? '<th>Catalog</th>' : ''}</tr></thead><tbody>${d.items
          .map(
            (p) =>
              `<tr data-stock-row="${html((p.name + ' ' + p.barcode).toLowerCase())}"><td><strong>${html(p.name)}</strong><br><span class="muted">${p.active ? 'Published' : p.queued ? 'Awaiting shop approval' : 'Hidden'}</span></td><td>${html(p.barcode)}</td><td>${money(p.price)}</td><td>${p.stock}</td>${
                stock
                  ? `<td><form class="inline-form" data-form="stock" data-id="${html(p.id)}" data-version="${p.version}"><input type="number" name="delta" placeholder="± units" aria-label="Stock adjustment for ${html(p.name)}" min="-99999" max="99999" required>${locationSelect(
                      d.inventory.locations.filter((l) => l.seller === p.seller),
                      'location',
                      true,
                    )}<button class="button">Update</button></form></td>`
                  : ''
              }${edit ? `<td><button class="small-link" data-edit="${html(p.id)}">Edit</button></td>` : ''}</tr>`,
          )
          .join(
            '',
          )}</tbody></table></div>${d.items.length ? '' : '<p class="muted">No products yet. Add a product to start selling.</p>'}</div><div id="edit-product"></div></section><section class="ops-section" data-section="orders" ${operationsTab === 'orders' ? '' : 'hidden'}><div class="panel"><h2>Order fulfillment</h2><div class="table-wrap"><table><thead><tr><th>Order</th><th>Product</th><th>Qty</th><th>Status</th><th>Next action</th></tr></thead><tbody>${d.lines
          .map((l) => {
            const next = {
              confirmed: 'picked',
              picked: 'packed',
              packed: 'shipped',
              shipped: 'delivered',
            }[l.status];
            return `<tr><td>${html(l.order_id.slice(0, 8).toUpperCase())}</td><td>${html(l.name)}</td><td>${l.qty}</td><td><span class="status">${html(l.status)}</span></td><td>${next && fulfill ? `<button class="outline-button" data-fulfill="${html(l.order_id)}" data-product="${html(l.product)}" data-status="${next}">Mark ${next}</button>` : '—'}</td></tr>`;
          })
          .join(
            '',
          )}</tbody></table></div>${d.lines.length ? '' : '<p class="muted">No orders to fulfill yet.</p>'}</div></section>`
      : ''
  }${edit ? `<section class="ops-section" data-section="product" ${operationsTab === 'product' ? '' : 'hidden'}><div class="panel"><h2>Add a product</h2>${productForm()}</div></section><section class="ops-section" data-section="staff" ${operationsTab === 'staff' ? '' : 'hidden'}><div class="panel"><h2>Invite team member</h2><p class="form-note">The team member must have an existing shopper account.</p><form class="form" data-form="staff"><label>Account email<input type="email" name="email" placeholder="staff@example.com" required></label><label>Role<select name="role">${(user.role === 'admin' ? ['seller', 'staff', 'stock', 'fulfillment', 'support', 'moderator'] : ['staff', 'stock', 'fulfillment']).map((r) => `<option>${r}</option>`).join('')}</select></label>${user.role === 'admin' ? '<label>Shop or workspace<input name="seller" placeholder="Shop name or Platform" required></label>' : ''}<p class="error"></p><button class="button">Send invitation</button></form></div></section>` : ''}${support ? `<section class="ops-section" data-section="tickets" ${operationsTab === 'tickets' ? '' : 'hidden'}><div class="panel"><h2>Support requests</h2><div class="stack">${d.tickets.map((t) => `<article class="ticket"><h3>${html(t.subject)}</h3><span class="status">${html(t.status)}</span><p>${html(t.message)}</p>${t.status === 'open' ? `<form class="form" data-form="reply" data-id="${html(t.id)}"><label>Response<textarea name="response" placeholder="Write a helpful response" required minlength="5" maxlength="2000"></textarea></label><p class="error"></p><button class="button">Reply and close</button></form>` : `<p>${html(t.response)}</p>`}</article>`).join('') || '<p class="muted">No support requests.</p>'}</div></div></section><section class="ops-section" data-section="returns" ${operationsTab === 'returns' ? '' : 'hidden'}><div class="panel"><h2>Return requests</h2><div class="stack">${d.returns.map((r) => `<article class="ticket"><h3>Order ${html(r.order_id.slice(0, 8))} · ${html(r.product)}</h3><p>${r.qty} units · ${money(r.qty * r.price)} gross item value</p><p>${html(r.reason)}</p><span class="status">${html(r.status)}</span>${r.status === 'requested' ? `<div class="row-actions"><button class="button" data-return="${html(r.id)}" data-status="approved">Approve received return</button><button class="outline-button" data-return="${html(r.id)}" data-status="rejected">Reject</button></div>` : ''}</article>`).join('') || '<p class="muted">No return requests.</p>'}</div></div></section>` : ''}${moderate ? `<section class="ops-section" data-section="reviews" ${operationsTab === 'reviews' ? '' : 'hidden'}><div class="panel"><h2>Review moderation</h2><div class="stack">${d.reviews.map((r) => `<article class="ticket"><h3>${html(r.name)} · ${r.rating}/5</h3><p>${html(r.body)}</p><button class="outline-button" data-moderate="${html(r.product)}" data-user="${html(r.user_id)}" data-published="${!r.published}">${r.published ? 'Hide review' : 'Publish review'}</button></article>`).join('') || '<p class="muted">No reviews to moderate.</p>'}</div></div></section>` : ''}${user.role === 'admin' ? `<section class="ops-section" data-section="audit" ${operationsTab === 'audit' ? '' : 'hidden'}><div class="panel"><h2>Activity log</h2><p class="status">${d.auditIntegrity.valid ? 'Audit chain verified' : 'Audit chain integrity failure'}</p><div class="table-wrap"><table><thead><tr><th>Time</th><th>Action</th><th>Target</th></tr></thead><tbody>${d.audit.map((a) => `<tr><td>${html(date(a.created))}</td><td>${html(a.action)}</td><td>${html(a.target)}</td></tr>`).join('')}</tbody></table></div></div></section>` : ''}`));
  target.append(fragment(enterpriseSections(d, user, extras)));
  const picker = $('#owner-tool', target);
  if (picker) prepareOwnerTools(target, picker);
}
async function render() {
  if (!panel) return;
  try {
    if (!state) await ready;
    switch (panel.id) {
      case 'team-panel':
        await renderTeam();
        break;
      case 'tracking-panel':
      case 'returns-panel':
        await serviceOrders();
        break;
      case 'cart-panel':
        await renderCart();
        break;
      case 'checkout-panel':
        await renderCheckout();
        break;
      case 'account-panel':
        renderAccount();
        break;
      case 'saved-panel':
        await renderSaved();
        break;
      case 'orders-panel':
        await renderOrders();
        break;
      case 'order-panel':
        await renderOrder();
        break;
      case 'support-panel':
        await renderSupport();
        break;
      case 'compare-panel':
        await renderCompare();
        break;
      case 'notifications-panel':
        await renderNotifications();
        break;
      case 'operations-panel':
        await renderOperations();
        break;
    }
  } catch (error) {
    errorPanel(error);
  }
}
ready.then(render).catch(errorPanel);
function showTab(id) {
  operationsTab = id;
  $$('[data-tab]').forEach((b) => {
    const active = b.dataset.tab === id;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  $$('[data-section]').forEach((s) => (s.hidden = s.dataset.section !== id));
}
function readForm(form) {
  return Object.fromEntries(
    Array.from(new FormData(form), ([key, value]) => [key.replace(/^cf-/, ''), value]),
  );
}
async function submitForm(form) {
  const data = readForm(form),
    type = form.dataset.form;
  switch (type) {
    case 'mfa-start': {
      const result = await api('/mfa/start', data);
      if (!form.isConnected) return;
      form.reset();
      form.hidden = true;
      $('#mfa-setup').replaceChildren(fragment(`<form class="form" data-form="mfa-confirm"><p class="form-note">In your authenticator app, add a time-based account named Cartfletch. Enter this setup key:</p><code class="setup-key">${html(result.secret)}</code><label>Authenticator code<input name="code" inputmode="numeric" placeholder="6-digit code" pattern="[0-9]{6}" required></label><p class="error"></p><button class="button">Verify and enable</button></form>`));
      $('#mfa-setup input').focus();
      break;
    }
    case 'mfa-confirm': {
      const result = await api('/mfa/confirm', data);
      await getIdentity();
      if(panel.id==='team-panel') { if(adminView!=='security')return; await renderTeam(); } else renderAccount();
      panel.prepend(fragment(`<div class="panel recovery-panel"><h2>Save your recovery codes</h2><p class="form-note">Each code works once. Keep them somewhere secure. They will only be shown now.</p><pre class="setup-key">${result.recovery.map(html).join('\n')}</pre><button class="button" data-dismiss-recovery>I've saved my codes</button></div>`));
      toast('Authenticator enabled.');
      break;
    }
    case 'mfa-disable':
      await api('/mfa/disable', data);
      await getIdentity();
      renderAccount();
      toast('Authenticator disabled.');
      break;
    case 'login':
    case 'register':
    case 'password-reset': {
      authEmail = data.email.trim();
      const path = type === 'password-reset' ? '/password/reset' : '/' + type;
      const result = await sendAuth(
        form,
        path,
        data,
        type === 'password-reset' ? 'password_reset' : type,
      );
      if (result.challengeId) {
        authChallenge = result;
        renderAccount();
        return;
      }
      state = result;
      authChallenge = null;
      updateHeader();
      renderAccount();
      toast('Welcome back.');
      break;
    }
    case 'email-verify': {
      const next = new URLSearchParams(location.search).get('next');
      state = await api('/email/verify', {
        challengeId: authChallenge.challengeId,
        code: data.code,
      });
      authChallenge = null;
      authMode = 'login';
      clearInterval(challengeTimer);
      if (/^\/admin(?:\/(?:vendors|catalog|support|fulfillment|team|trash|security|operations))?$/.test(next)) {
        location.replace(next);
        return;
      }
      history.replaceState(null,'','/account');
      updateHeader();
      renderAccount();
      toast('Email verified. You’re signed in.');
      break;
    }
    case 'password-confirm': {
      await api('/password/confirm', {
        challengeId: authChallenge.challengeId,
        code: data.code,
        password: data.password,
      });
      authChallenge = null;
      authMode = 'login';
      history.replaceState(null,'','/account');
      clearInterval(challengeTimer);
      renderAccount();
      toast('Password reset. Sign in with your new password.');
      break;
    }
    case 'email-resend': {
      authChallenge = await sendAuth(
        form,
        '/email/resend',
        { ...data, challengeId: authChallenge.challengeId },
        'email_resend',
      );
      renderAccount();
      toast('A fresh code has been issued.');
      break;
    }
    case 'coupon':
      coupon = data.coupon.trim().toUpperCase();
      await renderCart();
      history.replaceState(null, '', '/cart');
      if (state.cart.couponError) toast(state.cart.couponError, true);
      else toast(coupon ? 'Promo code applied.' : 'Promo code removed.');
      break;
    case 'checkout': {
      checkoutData = data;
      const newCoupon = data.coupon.trim().toUpperCase();
      if (newCoupon !== coupon) {
        coupon = newCoupon;
        history.replaceState(
          null,
          '',
          '/checkout' + (coupon ? '?coupon=' + encodeURIComponent(coupon) : ''),
        );
        await renderCheckout();
        toast('Updated total. Review before placing your order.');
        return;
      }
      const snapshot = JSON.stringify([
        state.cart.items.map((p) => [p.id, p.qty, p.price]),
        state.cart.total,
        data.name,
        data.email,
        data.address,
        coupon,
        data.paymentMethod,
      ]);
      let key;
      try {
        const previous = JSON.parse(sessionStorage.getItem('checkout-key') || 'null');
        key = previous?.snapshot === snapshot ? previous.key : crypto.randomUUID();
        sessionStorage.setItem('checkout-key', JSON.stringify({ snapshot, key }));
      } catch {
        key = crypto.randomUUID();
      }
      const previousAttempt = sessionStorage.getItem('checkout-sent');
      if (previousAttempt !== key && (!checkoutHold || Date.now() >= checkoutHold.expiresAt))
        checkoutHold = await api('/cart/reserve', { coupon, revision: state.cart.revision });
      sessionStorage.setItem('checkout-sent', key);
      let order;
      try {
        order = await api(
          '/checkout',
          {
            ...data,
            coupon,
            total: state.cart.total,
            revision: state.cart.revision,
            reservationId: checkoutHold?.id,
          },
          { 'Idempotency-Key': key },
        );
      } catch (error) {
        if (error.status) {
          checkoutHold = null;
          sessionStorage.removeItem('checkout-sent');
        }
        throw error;
      }
      sessionStorage.removeItem('checkout-key');
      sessionStorage.removeItem('checkout-sent');
      location.assign('/orders/' + order.id);
      break;
    }
    case 'seller':
      await api('/seller/apply', data);
      await getIdentity();
      renderAccount();
      toast('Your shop is ready.');
      break;
    case 'ticket':
      await api('/tickets', data);
      await renderSupport();
      toast('Support request sent.');
      break;
    case 'return':
      await api('/returns', {
        order: form.dataset.id,
        product: form.dataset.product,
        qty: Number(data.qty),
        reason: data.reason,
      });
      await renderOrder();
      toast('Return requested.');
      break;
    case 'review':
      await api('/reviews', {
        product: form.dataset.product,
        rating: Number(data.rating),
        body: data.body,
      });
      await renderOrder();
      toast('Review published.');
      break;
    case 'stock':
      await api('/operations/stock', {
        product: form.dataset.id,
        version: Number(form.dataset.version),
        delta: Number(data.delta),
        location: data.location,
      });
      await renderOperations();
      toast('Stock updated.');
      break;
    case 'product':
      await api('/operations/product', {
        ...data,
        price: Math.round(Number(data.price) * 100),
        stock: Number(data.stock || 0),
        ...(form.dataset.id
          ? {
              id: form.dataset.id,
              version: Number(form.dataset.version),
              active: data.active === 'true',
            }
          : {}),
      });
      operationsTab = 'inventory';
      await renderOperations();
      toast('Product saved.');
      break;
    case 'staff':
      await api('/operations/staff', data);
      form.reset();
      toast('Invitation sent.');
      break;
    default:
      if (await submitEnterprise(form, data, type)) break;
      throw Error('Unsupported action.');
    case 'reply':
      await api('/operations/ticket', { id: form.dataset.id, response: data.response });
      await renderOperations();
      toast('Support request closed.');
      break;
  }
}
document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const button = $('button[type=submit],button:not([type])', form);
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const error = $('.error', form);
  if (error) error.textContent = '';
  mutation(async () => {
    if (panel?.id === 'team-panel' && !['ops-refresh','mfa-start','mfa-confirm'].includes(form.dataset.form)) {
      const label = button?.textContent.trim() || 'Save';
      const context = form.closest('details.ticket')?.querySelector('summary small')?.textContent ||
        form.closest('article,tr,section')?.querySelector('h2,h3,td')?.textContent;
      if (!await confirmDesk(label+'?', (context ? context+' · ' : '') +
        deskFormEffect(form),label) || !form.isConnected) return;
    }
    await submitForm(form);
  })
    .catch((e) => {
      if (error) error.textContent = e.message;
      else toast(e.message, true);
    })
    .finally(() => {
      if (button) button.disabled = false;
    });
});
document.addEventListener('click', (event) => {
  const b = event.target.closest('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.compare) {
    toggleCompare(d.compare);
    return;
  }
  if (d.authMode) {
    if(!$('.auth-form button[type=submit]:disabled',panel))switchAuthMode(d.authMode,true);
    return;
  }
  if (d.passwordToggle) {
    const input = document.getElementById(d.passwordToggle);
    if (!input) return;
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(visible));
    b.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    return;
  }
  if ('dismissRecovery' in d) {
    b.closest('.recovery-panel').remove();
    return;
  }
  if ('retry' in d) {
    getIdentity().then(render).catch(errorPanel);
    return;
  }
  if (d.tab) {
    showTab(d.tab);
    return;
  }
  if (d.edit) {
    const p = operationsData.items.find((i) => i.id === d.edit);
    $('#edit-product').replaceChildren(fragment(`<div class="panel"><h2>Edit ${html(p.name)}</h2>${productForm(p)}</div>`));
    $('#edit-product').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }
  if (
    !(
      'add' in d ||
      'save' in d ||
      'quantity' in d ||
      'logout' in d ||
      'cancel' in d ||
      'fulfill' in d ||
      'return' in d ||
      'moderate' in d ||
      'invite' in d
    )
  )
    return;
  b.disabled = true;
  mutation(async () => {
    if (panel?.id === 'team-panel') {
      const label = b.textContent.trim();
      const item = b.closest('article,tr')?.querySelector('h3,td')?.textContent;
      if (!await confirmDesk(label+'?', 'logout' in d ? 'This ends your session on this device.' :
        (item ? item+' · ' : '')+(d.fulfill ? 'Update tracking to '+d.status+' for this order line.' :
        d.return ? 'Mark this return '+d.status+'. Approval creates a sandbox refund.' :
        'Change whether shoppers can read this review.'),label) || !b.isConnected) return;
    }
    if (d.add) {
      state.cart = await api('/cart', { product: d.add, qty: 1, delta: true });
      updateHeader();
      flyToBag(b);
      toast('Added to your bag.');
    } else if (d.save) {
      const saved = !state.wishlist.includes(d.save);
      await api('/wishlist', { product: d.save, saved });
      state.wishlist = saved
        ? [...state.wishlist, d.save]
        : state.wishlist.filter((id) => id !== d.save);
      updateHeader();
      if (panel?.id === 'saved-panel') await renderSaved();
      toast(
        saved ? 'Saved to your finds.' : 'Removed from saved finds.',
        false,
        !b.querySelector('[data-save-label]'),
      );
    } else if (d.quantity) {
      state.cart = await api('/cart', {
        product: d.quantity,
        qty: Number(d.value),
        expected: Number(d.expected),
      });
      updateHeader();
      await renderCart();
    } else if ('logout' in d) {
      state = await api('/logout', {});
      if (panel?.id === 'team-panel') {
        lockDesk();
        return;
      }
      authMode = 'login';
      authChallenge = null;
      authEmail = '';
      captchaFallback = false;
      clearInterval(challengeTimer);
      updateHeader();
      renderAccount();
      toast('Signed out.');
    } else if (d.cancel) {
      if (confirm('Cancel this sandbox order?')) {
        await api('/orders/cancel', { order: d.cancel });
        await renderOrder();
        toast('Order canceled.');
      }
    } else if (d.fulfill) {
      await api('/operations/fulfillment', {
        order: d.fulfill,
        product: d.product,
        status: d.status,
      });
      await renderOperations();
      toast('Fulfillment updated.');
    } else if (d.return) {
      await api('/operations/return', { id: d.return, status: d.status });
      await renderOperations();
      toast('Return updated.');
    } else if (d.invite) {
      await api('/invitations/accept', { id: d.invite });
      await getIdentity();
      renderAccount();
      toast('Invitation accepted.');
    } else if (d.moderate) {
      await api('/operations/review', {
        product: d.moderate,
        user: d.user,
        published: d.published === 'true',
      });
      await renderOperations();
      toast('Review visibility updated.');
    }
  })
    .catch(async (error) => {
      toast(error.message, true);
      if (d.quantity) await render().catch(() => {});
    })
    .finally(() => (b.disabled = false));
});
document.addEventListener('input', (e) => {
  if (e.target.matches('[data-strength]')) {
    const value = e.target.value,
      strength = e.target.closest('.field-group').querySelector('.password-strength');
    let level = 0;
    if (value.length) {
      level = value.length < 12 ? 1 : 2;
      if (value.length >= 12 && new Set(value).size >= 8) level = 3;
      if (value.length >= 16 && new Set(value).size >= 10) level = 4;
      if (/^(?:password|123456|qwerty|cartfletch|letmein)/i.test(value)||/(.{1,6})\1{2}/.test(value))level=Math.min(2,level);
    }
    strength.dataset.level = String(level);
    $('.strength-label', strength).textContent = [
      'Use a unique password of 12 or more characters.',
      'Too short. Use at least 12 characters.',
      'Weak. Add more unrelated words or characters.',
      'Good. Try 16 or more characters for a stronger password.',
      'Strong length and variety. Keep this password unique.',
    ][level];
  }
  if (e.target.id === 'stock-search') {
    const term = e.target.value.trim().toLowerCase();
    $$('[data-stock-row]').forEach((row) => (row.hidden = !row.dataset.stockRow.includes(term)));
  }
});
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const appearance = $('#appearance');
const root = document.documentElement;
appearance.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
let transition;
appearance.addEventListener('click', () => {
  transition?.skipTransition();
  $('.spotlight')?.classList.remove('changing-finish');
  const dark = appearance.getAttribute('aria-pressed') !== 'true';
  appearance.setAttribute('aria-pressed', String(dark));
  const apply = () => {
    root.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('cartfletch-theme', root.dataset.theme); } catch {}
  };
  if (reduceMotion.matches || !document.startViewTransition) {
    apply();
    return;
  }
  const box = appearance.getBoundingClientRect();
  root.style.setProperty('--sun-x', box.left + box.width / 2 + 'px');
  root.style.setProperty('--sun-y', box.top + box.height / 2 + 'px');
  root.classList.add('theme-change');
  const current=transition=document.startViewTransition(apply);
  current.finished.finally(()=>{if(transition===current)root.classList.remove('theme-change')});
});

if (panel?.id !== 'team-panel') {
const menus = $$('.browse details');
const finder = $('.finder');
const search = $('input', finder);
const matches = $('#matches');
const note = $('#search-note');
let timerSearch,
  pendingSearch,
  activeMatch = -1;
function closeSearch() {
  clearTimeout(timerSearch);
  pendingSearch?.abort();
  matches.hidden = true;
  search.setAttribute('aria-expanded', 'false');
  search.removeAttribute('aria-activedescendant');
  note.textContent = '';
  activeMatch = -1;
}
function recentQueries() {
  try {
    const saved = JSON.parse(localStorage.getItem('cf-recent'));
    if (Array.isArray(saved)) return saved.filter((v) => typeof v === 'string').slice(0, 5);
  } catch {}
  return [];
}
function remember(query) {
  if (!query) return;
  try {
    localStorage.setItem(
      'cf-recent',
      JSON.stringify([query, ...recentQueries().filter((q) => q !== query)].slice(0, 5)),
    );
  } catch {}
}
function suggest(items) {
  matches.replaceChildren();
  for (const [i, item] of items.entries()) {
    const option = document.createElement('a');
    option.id = 'match-' + i;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.tabIndex = -1;
    option.href = item.url;
    if (item.image) {
      const image = new Image(44, 44);
      image.alt = '';
      image.src = '/images/' + item.image + '.jpg';
      option.append(image);
    }
    const label = document.createElement('span');
    label.textContent = item.label;
    option.append(label);
    option.onclick = () => remember(search.value.trim());
    matches.append(option);
  }
  matches.hidden = !items.length;
  search.setAttribute('aria-expanded', String(!!items.length));
  note.textContent = '';
}
function queryCatalog() {
  closeSearch();
  const query = search.value.trim();
  $('[data-clear-search]', finder).hidden = !search.value;
  if (!query) {
    const recent = recentQueries();
    suggest(
      recent.length
        ? recent.map((q) => ({ label: 'Recent · ' + q, url: '/shop?q=' + encodeURIComponent(q) }))
        : [
            { label: 'Lighting', image: 'studio-01-1', url: '/shop?q=lamp' },
            { label: 'Tableware', image: 'studio-13-3', url: '/shop?q=mug' },
            { label: 'Headphones', image: 'headphones', url: '/shop?q=headphones' },
            { label: 'Browse all collections', url: '/collections' },
          ],
    );
    return;
  }
  timerSearch = setTimeout(async () => {
    const controller = new AbortController();
    pendingSearch = controller;
    try {
      const response = await fetch('/api/suggest?q=' + encodeURIComponent(query), {
        signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const rows = await response.json();
      if (controller.signal.aborted) return;
      const choices = rows.map((p) => ({
        label: p.name + ' · ' + money(p.price),
        image: p.image,
        url: '/product/' + encodeURIComponent(p.id),
      }));
      for (const [key, prefix] of [
        ['category', 'Department'],
        ['seller', 'Shop'],
      ]) {
        const match = rows.find((p) => p[key].toLowerCase().includes(query.toLowerCase()));
        if (match)
          choices.push({
            label: prefix + ' · ' + match[key],
            url:
              '/shop?' + (key === 'category' ? 'category' : 'q') + '=' + encodeURIComponent(match[key]),
          });
      }
      choices.push({
        label: rows.length ? 'Show all matches for “' + query + '”' : 'No matches · Browse all products',
        url: rows.length ? '/shop?q=' + encodeURIComponent(query) : '/shop',
      });
      suggest(choices);
    } catch {
      if (!controller.signal.aborted)
        note.textContent = 'Suggestions unavailable. Press Enter to search.';
    }
  }, 110);
}
finder.onsubmit = () => remember(search.value.trim());
search.addEventListener('input', queryCatalog);
search.addEventListener('focus', queryCatalog);
search.addEventListener('click', () => {
  if (matches.hidden) queryCatalog();
});
$('[data-clear-search]', finder).onclick = () => {
  search.value = '';
  search.focus();
  queryCatalog();
};
finder.addEventListener('submit', closeSearch);
search.addEventListener('keydown', (e) => {
  if (matches.hidden || e.isComposing) return;
  const list = [...matches.children];
  if (e.key === 'Enter' && activeMatch >= 0) {
    e.preventDefault();
    list[activeMatch].click();
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  activeMatch =
    e.key === 'ArrowDown'
      ? (activeMatch + 1) % list.length
      : activeMatch <= 0
        ? list.length - 1
        : activeMatch - 1;
  list.forEach((a, i) => a.setAttribute('aria-selected', String(i === activeMatch)));
  search.setAttribute('aria-activedescendant', list[activeMatch].id);
  list[activeMatch].scrollIntoView({ block: 'nearest' });
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeSearch();
  const open = menus.find((d) => d.open);
  if (open) {
    open.open = false;
    $('summary', open).focus();
  }
});
for (const type of ['click', 'focusin'])
  document.addEventListener(type, (event) => {
    if (!finder.contains(event.target)) closeSearch();
    menus.forEach((menu) => {
      if (!menu.contains(event.target)) menu.open = false;
    });
  });
for (const menu of menus) {
  menu.addEventListener('toggle', () => {
    if (!menu.open) return;
    closeSearch();
    for (const other of menus) if (menu !== other) other.open = false;
  });
  menu.addEventListener('keydown', (event) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    menu.open = true;
    const links = $$('a', menu).filter((a) => a.getClientRects().length);
    const i = links.indexOf(document.activeElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? links.length - 1
          : event.key === 'ArrowDown'
            ? (i + 1) % links.length
            : i <= 0
              ? links.length - 1
              : i - 1;
    links[next]?.focus();
  });
}
addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  closeSearch();
  menus.forEach((d) => (d.open = false));
  getIdentity().then(render).catch(errorPanel);
});
}
const smallFooter=matchMedia('(max-width:720px)');
const foldFooter=()=>$$('.foot-grid details').forEach(d=>{d.open=!smallFooter.matches});
smallFooter.addEventListener('change',foldFooter);
foldFooter();
document.addEventListener('click',e=>{
  const pick=e.target.closest('[data-swatch]');
  if(!pick)return;
  const card=pick.closest('.product-card');
  const item=JSON.parse(pick.dataset.option);
  const url='/product/'+encodeURIComponent(item.id);
  $$('[data-swatch]',card).forEach(b=>b.setAttribute('aria-pressed',String(b===pick)));
  const picture=$('.product-picture a',card);
  picture.href=url;
  picture.setAttribute('aria-label','View '+item.name);
  const img=$('img',picture);
  img.src='/images/'+item.image+'.jpg';
  img.alt=item.name;
  const title=$('h3 a',card);
  title.href=url;
  title.textContent=item.name;
  $('.price',card).textContent=money(item.price);
  const add=$('[data-add]',card),save=$('[data-save]',card);
  add.dataset.add=item.id;
  add.disabled=!item.stock;
  add.setAttribute('aria-label','Add '+item.name+' to bag');
  $('.sold-label',card).hidden=!!item.stock;
  save.dataset.save=item.id;
  save.dataset.saveName=item.name;
  $('[data-compare]',card).dataset.compare=item.id;
  if(state)updateHeader();
  updateCompare();
});
for (const type of ['contextmenu','dragstart']) {
  document.addEventListener(type, event => {
    if (event.target instanceof HTMLImageElement) event.preventDefault();
  });
}

const spotlight = $('.spotlight');
const tones = $$('[data-tone]');
for (const [index, tone] of tones.entries()) {
  tone.addEventListener('click', () => {
    spotlight.classList.add('changing-finish');
    spotlight.dataset.finish = tone.dataset.tone;
    tones.forEach(b => b.setAttribute('aria-pressed', String(b === tone)));
    for (const selector of ['.lamp', '.finish-link']) {
      $$(selector, spotlight).forEach((item, i) => { item.hidden = i !== index; });
    }
  });
  tone.addEventListener('keydown', event => {
    if (!['ArrowRight', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const next = tones[(index + offset + tones.length) % tones.length];
    next.focus();
    next.click();
  });
}
const returnLink = $('.to-top');
function readingProgress() {
  if (!returnLink) return;
  const range = root.scrollHeight - innerHeight;
  returnLink.hidden = scrollY < Math.min(innerHeight * .5, range * .6) || range <= 0;
  $('circle',returnLink).setAttribute('stroke-dashoffset', String(100 - 100 * scrollY / Math.max(1,range)));
}
addEventListener('scroll', readingProgress, { passive:true });
new ResizeObserver(readingProgress).observe(document.body);
readingProgress();

function flyToBag(button) {
  if (reduceMotion.matches || !button.animate) return;
  const source = button.closest('.product-card,.detail-grid')?.querySelector('img');
  const bag = $('.bag-link');
  const from = button.getBoundingClientRect();
  const to = bag.getBoundingClientRect();
  const photo = document.createElement('img');
  photo.src = source?.src || '/logo.svg';
  photo.alt = '';
  photo.className = 'flying';
  document.body.append(photo);
  const x = from.left + from.width/2, y = from.top + from.height/2;
  const endX = to.left + to.width/2, endY = to.top + to.height/2;
  const frame = (left, top, scale) => ({transform:'translate('+left+'px,'+top+'px) scale('+scale+')'});
  const flight = photo.animate([frame(x,y,.4),frame((x+endX)/2,y*.52-46,1),frame(endX,endY,.2)],
    {duration:680, easing:'cubic-bezier(.2,.6,.4,1)'});
  flight.onfinish = () => {
    photo.remove();
    bag.animate([{scale:1},{scale:1.16},{scale:1}],{duration:300});
  };
}
function online() {
  const banner = $('.offline-banner');
  if (navigator.onLine) {
    banner?.remove();
  } else if (!banner) {
    const el = document.createElement('div');
    el.className = 'offline-banner';
    el.textContent = 'You’re offline. Reconnect to update your bag or place an order.';
    document.body.prepend(el);
  }
}
window.addEventListener('online', online);
window.addEventListener('offline', online);
online();

// Extended marketplace workflows share the existing CSRF-aware request queue.
let compareIds = [];
try {
  compareIds = JSON.parse(localStorage.getItem('cf-compare') || '[]')
    .filter((x) => typeof x === 'string')
    .slice(0, 3);
} catch {}
function updateCompare() {
  $$('[data-compare]').forEach((b) =>
    b.setAttribute('aria-pressed', String(compareIds.includes(b.dataset.compare))),
  );
  let bar = $('#compare-bar');
  if (!compareIds.length || panel?.id === 'compare-panel' || !$('main [data-compare]')) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement('aside');
    bar.id = 'compare-bar';
    bar.className = 'compare-bar';
    const productAction = $('.detail-copy [data-compare]');
    if (productAction) productAction.after(bar);
    else document.body.append(bar);
  }
  bar.replaceChildren(fragment(`<span>${compareIds.length} selected</span><a class="button" href="/compare?ids=${encodeURIComponent(compareIds.join(','))}">Compare products</a><button class="compare-link" data-form-clear-compare type="button">Clear</button>`));
  $('[data-form-clear-compare]', bar).onclick = () => {
    compareIds = [];
    localStorage.removeItem('cf-compare');
    updateCompare();
  };
}
function toggleCompare(id) {
  if (compareIds.includes(id)) compareIds = compareIds.filter((x) => x !== id);
  else if (compareIds.length === 3) {
    toast('Choose up to three products.', true);
    return;
  } else compareIds.push(id);
  localStorage.setItem('cf-compare', JSON.stringify(compareIds));
  updateCompare();
  if (panel?.id === 'compare-panel') {
    history.replaceState(null, '', '/compare?ids=' + encodeURIComponent(compareIds.join(',')));
    renderCompare().catch(errorPanel);
  }
}
async function renderCompare() {
  const ids = (new URLSearchParams(location.search).get('ids') || compareIds.join(','))
    .split(',')
    .filter(Boolean);
  if (!ids.length) {
    panel.replaceChildren(fragment(empty(
      'Choose products to compare.',
      'Select Compare on up to three products in the collection.',
    )));
    return;
  }
  const items = await api('/compare?ids=' + encodeURIComponent(ids.join(',')));
  compareIds = items.map((p) => p.id);
  localStorage.setItem('cf-compare', JSON.stringify(compareIds));
  const rows = [
    ['Price', (p) => money(p.price)],
    ['Seller', (p) => p.seller],
    ['Availability', (p) => (p.stock ? `${p.stock} available` : 'Sold out')],
    ['Category', (p) => p.category],
    ...[...new Set(items.flatMap(p=>Object.keys(JSON.parse(p.attributes_json||'{}'))))].map((k) => [
      k,
      (p) => JSON.parse(p.attributes_json || '{}')[k] || '—',
    ]),
    ['Description', (p) => p.description],
  ];
  panel.replaceChildren(fragment(items.length
    ? `<div class="panel table-wrap" role="region" tabindex="0" aria-label="Product comparison"><table class="comparison-table"><thead><tr><th scope="col">Product</th>${items.map((p) => `<th scope="col"><img src="/images/${html(p.image)}.jpg" alt="${html(p.name)}"><a href="/product/${html(p.id)}">${html(p.name)}</a><button class="compare-link" data-compare="${html(p.id)}">Remove</button></th>`).join('')}</tr></thead><tbody>${rows.map(([label, value]) => `<tr class="${new Set(items.map(value)).size>1?'diff':''}"><th scope="row">${html(label)}</th>${items.map((p) => `<td>${html(value(p))}</td>`).join('')}</tr>`).join('')}<tr><th scope="row">Purchase</th>${items.map((p) => `<td><button class="button" data-add="${html(p.id)}" ${p.stock ? '' : 'disabled'}>Add to bag</button></td>`).join('')}</tr></tbody></table></div><a class="text-link" href="/shop">Continue shopping →</a>`
    : empty('Products unavailable.', 'Browse the collection for current products.')));
  updateCompare();
}
const ef = (type, body, label = 'Save', attrs = '') =>
  `<form class="form" data-form="${type}" ${attrs}>${body}<p class="error" role="alert"></p><button class="button" type="submit">${label}</button></form>`;
const field = (name, label, placeholder, type = 'text', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" placeholder="${placeholder}" ${extra}></label>`;
const selectField = (name, label, options) =>
  `<label>${label}<select name="${name}" ${options.some((o) => Array.isArray(o) && o[0] === '') ? '' : 'required'}>${options.map((o) => `<option value="${html(Array.isArray(o) ? o[0] : o)}">${html(Array.isArray(o) ? o[1] : o)}</option>`).join('')}</select></label>`;
const area = (name, label, placeholder) =>
  `<label>${label}<textarea name="${name}" placeholder="${placeholder}" minlength="10" maxlength="1000" required></textarea></label>`;
const statusText = (status) => `<span class="status">${html(status)}</span>`;
const stamp = (n) => html(new Date(n).toLocaleString());
const locationSelect = (locations, name, optional = false) =>
  selectField(name, 'Stock location', [
    ...(optional ? [['', 'Main stockroom']] : []),
    ...locations.map((l) => [l.id, l.seller + ' · ' + l.code]),
  ]);
function enterpriseTabs(user) {
  const list = [];
  const can = (...roles) => roles.includes(user.role);
  if (can('admin', 'seller', 'stock')) list.push(['locations', 'Warehouses']);
  if (can('admin', 'seller', 'staff', 'stock', 'fulfillment'))
    list.push(['scans', 'Barcode operations']);
  if (can('admin', 'seller', 'staff', 'fulfillment')) list.push(['tracking', 'Shipments']);
  if (can('admin', 'seller')) list.push(['media', 'Media library'], ['payouts', 'Payouts']);
  if (can('admin'))
    list.push(['growth', 'Promotions'], ['accounts', 'Accounts & appeals'], ['reports', 'Reports']);
  if (can('admin', 'support')) list.push(['disputes', 'Disputes']);
  return list;
}
function enterpriseSections(d, user, tabs) {
  const i = d.inventory,
    c = d.controls,
    admin = user.role === 'admin',
    seller = user.role === 'seller',
    stock = ['admin', 'seller', 'stock'].includes(user.role),
    fulfill = ['admin', 'seller', 'staff', 'fulfillment'].includes(user.role);
  const loc = i?.locations || [],
    product = d.items.map((p) => [p.id + '|' + p.version, p.name + ' · ' + p.seller]);
  const listing = (rows, fn) =>
    rows.length ? rows.map(fn).join('') : '<p class="muted">No records yet.</p>';
  const table = (heads, rows) =>
    `<div class="table-wrap"><table><thead><tr>${heads.map((x) => `<th>${html(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((x) => `<td>${html(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return tabs
    .map(([key, label]) => {
      let body = '';
      if (key === 'locations')
        body = `<div class="panel"><h2>Stock locations</h2>${table(
          ['Seller', 'Code', 'Location', 'Units'],
          loc.map((l) => [l.seller, l.code, l.name, l.units]),
        )}${admin || seller ? ef('location', (admin ? field('seller', 'Seller', 'Shop name', 'text', 'required') : '') + field('code', 'Location code', 'NORTH', 'text', 'required') + field('name', 'Location name', 'North stockroom', 'text', 'required'), 'Create location') : ''}</div><div class="panel"><h2>Transfer stock</h2>${
          product.length && loc.length > 1
            ? ef(
                'transfer',
                selectField('productVersion', 'Product', product) +
                  selectField(
                    'from',
                    'From',
                    loc.map((l) => [l.id, l.seller + ' · ' + l.code]),
                  ) +
                  selectField(
                    'to',
                    'To',
                    loc.map((l) => [l.id, l.seller + ' · ' + l.code]),
                  ) +
                  field('qty', 'Quantity', '1', 'number', 'min="1" max="99999" required'),
                'Transfer units',
              )
            : '<p>Create another location to transfer stock.</p>'
        }</div><div class="panel"><h2>Reconciliation</h2><p class="status">${i.reconciliation.length + (i.ledgerReconciliation?.length || 0) ? `${i.reconciliation.length + (i.ledgerReconciliation?.length || 0)} mismatches` : 'All location totals and ledger reconcile'}</p>${table(
          ['Product', 'Location', 'Quantity'],
          i.levels.map((l) => [l.product_name, l.code, l.quantity]),
        )}<h2>Stock ledger</h2>${table(
          ['Product', 'Location', 'Change', 'Reason'],
          i.movements.map((m) => [m.name, m.code || 'Legacy', m.delta, m.reason]),
        )}</div>`;
      if (key === 'scans')
        body = `<div class="panel"><h2>Scan inventory barcode</h2><p class="form-note">Use a USB barcode reader or enter the printed product code.</p>${ef(
          'scan',
          selectField('action', 'Operation', [
            ...(stock ? [['receive', 'Receive stock']] : []),
            ...(fulfill
              ? [
                  ['pick', 'Pick order line'],
                  ['pack', 'Pack order line'],
                ]
              : []),
          ]) +
            field('barcode', 'Barcode', '810000000000', 'text', 'required') +
            (stock
              ? field('qty', 'Receiving quantity', '1', 'number', 'min="1" max="99999" value="1"') +
                locationSelect(loc, 'location', true)
              : '') +
            (fulfill ? field('order', 'Order ID for pick or pack', 'Full order ID') : ''),
          'Record scan',
        )}</div>`;
      if (key === 'tracking')
        body = `<div class="panel"><h2>Shipment tracking</h2>${listing(i.shipments, (sh) => `<article class="ticket"><h3>${html(sh.tracking)} · ${html(sh.seller)}</h3><p>${html(sh.order_id)}</p>${statusText(sh.status)}${['in-transit', 'out-for-delivery'].includes(sh.status) ? ef('tracking', '', sh.status === 'in-transit' ? 'Mark out for delivery' : 'Mark delivered', `data-id="${html(sh.id)}"`) : ''}</article>`)}</div>`;
      if (key === 'media')
        body = `<div class="panel"><h2>Upload product photo</h2><p class="form-note">JPEG, PNG or WebP, up to 3 MB. Each image is quarantined, decoded and sanitized before catalog use.</p>${ef('media-upload', (admin ? field('seller', 'Seller', 'Shop name', 'text', 'required') : '') + '<label>Product image<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required></label>', 'Upload for scanning')}${ef('ops-refresh', '', 'Refresh scan status')}</div><div class="panel"><h2>Media library</h2>${listing(d.media, (m) => `<article class="ticket media-record">${m.status === 'approved' ? `<img src="/api/operations/media/${html(m.id)}" alt="${html(m.filename)}">` : ''}<div><h3>${html(m.filename)}</h3><p>${html(m.seller)}</p>${statusText(m.status)}<p>${html(m.reason || '')}</p>${m.status === 'failed' ? ef('media-retry', '', 'Retry scanner', `data-id="${html(m.id)}"`) : ''}</div></article>`)}</div>`;
      if (key === 'growth')
        body = `<div class="panel"><h2>Create promotion</h2>${ef('promotion', field('code', 'Code', 'GLACIER15', 'text', 'required') + field('percent', 'Discount percent', '15', 'number', 'min="1" max="75" required') + field('minimum', 'Minimum subtotal in cents', '0', 'number', 'min="0" required') + field('maxUses', 'Maximum uses', '100', 'number', 'min="1" required') + field('perOwner', 'Uses per shopper', '1', 'number', 'min="1" required') + field('days', 'Duration in days', '30', 'number', 'min="1" max="365" required') + '<label><input type="checkbox" name="listed" value="yes"> Show on the public offers page</label>', 'Create promotion')}${listing(c.promotions, (p) => `<article class="ticket"><h3>${html(p.code)} · ${p.percent}%</h3><p>${p.uses}/${p.max_uses} redeemed · ${p.listed ? "Public" : "Private"}</p>${ef('promotion-status', `<input type="hidden" name="code" value="${html(p.code)}"><input type="hidden" name="active" value="${!p.active}">`, p.active ? 'Pause promotion' : 'Activate promotion')}</article>`)}</div><div class="panel"><h2>Send campaign</h2>${ef('campaign', field('title', 'Campaign title', 'Discover something new', 'text', 'required') + area('body', 'Message', 'Tell opted-in shoppers about your campaign') + selectField('category', 'Audience', [['', 'All opted-in shoppers'], 'Technology', 'Living', 'Style', 'Everyday']), 'Queue campaign')}${listing(c.campaigns, (p) => `<article class="ticket"><h3>${html(p.title)}</h3>${statusText(p.status)}<p>${p.recipient_count} recipients</p></article>`)}</div>`;
      if (key === 'accounts')
        body = `<div class="panel"><h2>Account access</h2>${listing(
          c.users.filter((u) => u.role !== 'admin'),
          (u) =>
            `<details class="ticket">${panel.id === 'team-panel' ? ownerAccountSummary(u) : `<summary>${html(u.name)} · ${html(u.email)} · ${u.restricted ? 'Restricted' : html(u.role)}</summary>`}${ef('account-status', `<input type="hidden" name="user" value="${html(u.id)}"><input type="hidden" name="active" value="${!u.restricted}">` + area('reason', 'Reason', 'Explain this access decision'), u.restricted ? 'Restore access' : 'Restrict account')}</details>`,
        )}</div><div class="panel"><h2>Appeals</h2>${listing(c.appeals, (a) => `<article class="ticket"><h3>${html(a.name)}</h3><p>${html(a.message)}</p>${statusText(a.status)}${a.status === 'open' ? ef('appeal-resolve', selectField('status', 'Decision', ['approved', 'rejected']) + area('resolution', 'Resolution', 'Explain your decision'), 'Resolve appeal', `data-id="${html(a.id)}"`) : `<p>${html(a.resolution)}</p>`}</article>`)}</div>`;
      if (key === 'payouts')
        body = `<div class="panel"><h2>Sandbox payouts</h2>${seller ? `<p class="detail-price">${money(c.balance.available)} available</p>${ef('payout', field('amount', 'Amount in USD', '20.00', 'number', 'min="0.01" step="0.01" required'), 'Request payout')}` : ''}${listing(c.payouts, (p) => `<article class="ticket"><h3>${html(p.seller)} · ${money(p.amount)}</h3>${statusText(p.status)}${admin && p.status === 'requested' ? ef('payout-resolve', selectField('status', 'Decision', ['paid', 'rejected']), 'Process payout', `data-id="${html(p.id)}"`) : ''}</article>`)}</div>`;
      if (key === 'disputes')
        body = `<div class="panel"><h2>Order disputes</h2>${listing(c.disputes, (p) => `<article class="ticket"><h3>${html(p.order_id)}</h3><p>${html(p.reason)}</p>${statusText(p.status)}${p.status === 'open' ? ef('dispute-resolve', selectField('status', 'Decision', ['upheld', 'rejected']) + area('resolution', 'Resolution', 'Explain the decision'), 'Resolve dispute', `data-id="${html(p.id)}"`) : `<p>${html(p.resolution)}</p>`}</article>`)}</div>`;
      if (key === 'reports')
        body = `<div class="panel"><h2>Platform sales report</h2>${table(
          ['Metric', 'Value'],
          Object.entries(c.salesReport).map(([k, v]) => [k, k === 'orders' ? v : money(v)]),
        )}<h2>Background jobs</h2>${table(
          ['State', 'Count'],
          c.jobReport.map((j) => [j.state, j.count]),
        )}<p class="status">Audit chain ${d.auditIntegrity.valid ? 'verified' : 'failed'}</p></div>`;
      return `<section class="ops-section enterprise-section" data-section="${key}" ${operationsTab === key ? '' : 'hidden'}>${body}</section>`;
    })
    .join('');
}
async function renderRestricted() {
  const target = state.user;
  panel.replaceChildren(fragment(`<div class="panel"><h2>Account restricted</h2><p>${html(target.restrictionReason)}</p><div id="appeals"></div><button class="outline-button" data-logout>Sign out</button></div>`));
  try {
    const appeals = await api('/appeals');
    if (state.user?.id !== target.id || !$('#appeals')) return;
    $('#appeals').replaceChildren(fragment(appeals
        .map(
          (a) =>
            `<article class="ticket"><p>${html(a.message)}</p>${statusText(a.status)}<p>${html(a.resolution || '')}</p></article>`,
        )
        .join('') +
      (appeals.some((a) => a.status === 'open')
        ? ''
        : ef(
            'appeal',
            area('message', 'Your appeal', 'Explain why this decision should be reviewed'),
            'Submit appeal',
          ))));
  } catch (e) {
    toast(e.message, true);
  }
}
async function renderAccountExtras() {
  const target = $('#account-extras');
  if (!target) return;
  const [prefs, sessions] = await Promise.all([api('/preferences'), api('/account/sessions')]);
  if (!target.isConnected) return;
  if (panel.id === 'team-panel') return renderSecurityExtras(target, prefs, sessions);
  target.replaceChildren(fragment(`<div class="content-columns"><div class="panel"><h2>Preferences</h2>${ef(
    'preferences',
    [
      ['personalized', 'Personalized recommendations'],
      ['campaigns', 'Promotional messages'],
      ['push', 'Device notification preference'],
    ]
      .map(
        ([name, label]) =>
          `<label class="check-control"><input type="checkbox" name="${name}" ${prefs[name] ? 'checked' : ''}>${label}</label>`,
      )
      .join(''),
    'Save preferences',
  )}</div><div class="panel"><h2>Active sessions</h2>${sessions.map((s) => `<article class="ticket"><h3>${html(s.device)} ${s.current ? '· Current' : ''}</h3><p>Signed in ${stamp(s.created_at)}</p>${s.current ? '' : ef('revoke', '', 'End session', `data-id="${html(s.id)}"`)}</article>`).join('')}${sessions.length > 1 ? ef('revoke', '', 'End other sessions', 'data-id="others"') : ''}<a href="/api/account/export" download="cartfletch-account.json" class="text-link">Export account data</a></div></div>`));
}
async function renderNotifications() {
  const notices = await api('/notifications');
  panel.replaceChildren(fragment(`<div class="panel"><h2>Recent activity</h2><a class="text-link" href="/account#privacy">Notification preferences →</a>${notices.some((n) => !n.read) ? ef('notification-read', '', 'Mark all as read', 'data-id="all"') : ''}${notices.map((n) => `<article class="ticket"><h3>${html(n.title)}</h3><p>${html(n.body)}</p><p class="muted">${stamp(n.created)}</p>${n.link ? `<a class="text-link" href="${html(n.link)}">View details →</a>` : ''}${n.read ? '' : ef('notification-read', '', 'Mark as read', `data-id="${html(n.id)}"`)}</article>`).join('') || '<p class="muted">No notifications yet.</p>'}</div>`));
}
function shipmentPanels(o) {
  return `<div class="panel"><h2>Shipments</h2>${(o.shipments || []).map((s) => `<article class="ticket"><h3>${html(s.seller)}</h3><p>${html(s.tracking)}</p>${statusText(s.status)}<ol class="shipment-events">${s.events.map((e) => `<li>${html(e.status)} <span>${stamp(e.created)}</span></li>`).join('')}</ol></article>`).join('')}</div><div class="panel"><h2>Order dispute</h2>${(o.disputes || []).map((d) => `<article class="ticket"><p>${html(d.reason)}</p>${statusText(d.status)}<p>${html(d.resolution || '')}</p></article>`).join('') || ef('dispute', area('reason', 'Tell us about the issue', 'Describe the issue with your order'), 'Open dispute', `data-id="${html(o.id)}"`)}</div>`;
}
async function submitEnterprise(form, data, type) {
  const id = form.dataset.id;
  if (type === 'preferences') {
    await api(
      '/preferences',
      Object.fromEntries(['personalized', 'campaigns', 'push'].map((k) => [k, Boolean(data[k])])),
    );
    await getIdentity();
    await renderAccountExtras();
  } else if (type === 'revoke') {
    await api('/account/sessions/revoke', { id });
    await renderAccountExtras();
  } else if (type === 'appeal') {
    await api('/appeals', data);
    await renderRestricted();
  } else if (type === 'notification-read') {
    await api('/notifications/read', { id });
    await renderNotifications();
  } else if (type === 'dispute') {
    await api('/disputes', { order: id, ...data });
    await renderOrder();
  } else if (type === 'media-upload') {
    const file = data.file;
    if (!file?.size) throw Error('Choose an image.');
    const response = await fetch(
      '/api/operations/media?' +
        new URLSearchParams({ filename: file.name, seller: data.seller || '' }),
      {
        method: 'POST',
        headers: { 'Content-Type': file.type, 'X-CSRF-Token': state.csrf },
        body: file,
        credentials: 'same-origin',
      },
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    await renderOperations();
    toast('Image queued for scanning.');
    return true;
  } else if (type === 'ops-refresh') await renderOperations();
  else {
    const routes = {
      location: 'location',
      transfer: 'transfer',
      scan: 'scan',
      tracking: 'tracking',
      'media-retry': 'media/retry',
      promotion: 'promotion',
      'promotion-status': 'promotion/status',
      campaign: 'campaign',
      'account-status': 'account-status',
      'appeal-resolve': 'appeal',
      payout: 'payout',
      'payout-resolve': 'payout/resolve',
      'dispute-resolve': 'dispute',
    };
    if (!routes[type]) return false;
    if (id) data.id = id;
    if (type === 'transfer') {
      const [product, version] = data.productVersion.split('|');
      Object.assign(data, { product, version: Number(version), qty: Number(data.qty) });
    }
    if (type === 'scan') {
      form.dataset.eventId ||= crypto.randomUUID();
      data.eventId = form.dataset.eventId;
      data.qty = Number(data.qty || 1);
    }
    if (type === 'promotion') data.listed = data.listed === 'yes';
    if (type === 'promotion')
      for (const k of ['percent', 'minimum', 'maxUses', 'perOwner', 'days'])
        data[k] = Number(data[k]);
    if (['promotion-status', 'account-status'].includes(type)) data.active = data.active === 'true';
    if (type === 'payout') data.amount = Math.round(Number(data.amount) * 100);
    await api('/operations/' + routes[type], data);
    await renderOperations();
  }
  toast('Saved successfully.');
  return true;
}

function enableVariantNavigation() {
  const picture = $('.detail-picture');
  const copy = $('.detail-copy');
  if (!picture || !$('.variant-list', copy)) return;
  let pending,
    currentPath = location.pathname;
  const status = document.createElement('p');
  status.className = 'variant-status';
  status.setAttribute('role', 'status');
  copy.after(status);
  async function choose(url, fromHistory = false) {
    pending?.abort();
    if (url.pathname === currentPath) {
      $('.detail-actions', copy).inert = false;
      copy.removeAttribute('aria-busy');
      status.textContent = '';
      return;
    }
    const request = (pending = new AbortController());
    copy.setAttribute('aria-busy', 'true');
    $('.detail-actions', copy).inert = true;
    status.textContent = 'Updating selection…';
    try {
      const response = await fetch(url, {
        signal: request.signal,
        headers: { Accept: 'application/vnd.cartfletch.variant+json' },
      });
      if (!response.ok) throw Error('This option is unavailable.');
      const view = await response.json();
      if (request.signal.aborted) return;
      const detail = fragment(view.content);
      const nextPicture = $('.detail-picture', detail),
        nextCopy = $('.detail-copy', detail);
      const online = $('[data-viewing]', nextCopy);
      const activeKey = document.activeElement?.dataset.variant;
      const changed = picture.dataset.finish !== nextPicture.dataset.finish;
      if (picture.dataset.model !== nextPicture.dataset.model) {
        location.assign(url);
        return;
      }
      const image = $('img', picture);
      const nextImage = $('img', nextPicture);
      if (image.src !== nextImage.src) {
        image.src = nextImage.src;
        image.alt = nextImage.alt;
        if (!reduceMotion.matches && !picture.classList.contains('rendered'))
          image.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 250 });
      }
      if (changed) {
        picture.dataset.finish = nextPicture.dataset.finish;
        picture.dispatchEvent(new Event('finishchange'));
      }
      presence.dataset.viewing = online.dataset.viewing;
      presence.hidden = true;
      online.replaceWith(presence);
      copy.replaceChildren(...nextCopy.childNodes);
      for (const selector of ['.breadcrumbs', '.review-section', '.catalog-section']) {
        const replacement = $(selector, detail);
        if (replacement) $(selector)?.replaceWith(replacement);
      }
      document.title = view.heading;
      $('link[rel=canonical]').href = view.url;
      $('meta[name=description]').content = view.description;
      for (const [key, value] of Object.entries({
        title: view.heading,
        description: view.description,
        image: view.socialImage,
        url: view.url,
      })) {
        $('meta[property="og:' + key + '"]').content = value;
      }
      const structured = $('script[type="application/ld+json"]');
      if (structured)
        structured.textContent = JSON.stringify({
          '@context': 'https://schema.org',
          '@graph': view.schema,
        });
      currentPath = url.pathname;
      if (!fromHistory) history.pushState(null, '', url);
      if (activeKey)
        $$('[aria-current=page]', copy)
          .find((a) => a.dataset.variant === activeKey)
          ?.focus({ preventScroll: true });
      updateHeader();
      presence.dispatchEvent(new Event('variant'));
      status.textContent = $('h1', copy).textContent + ' ' + $('.detail-price', copy).textContent;
    } catch (error) {
      if (request.signal.aborted) return;
      if (fromHistory) {
        location.reload();
        return;
      }
      status.textContent = 'Could not load this option. Please try again.';
      toast(status.textContent, true);
    } finally {
      if (request === pending) {
        copy.removeAttribute('aria-busy');
        $('.detail-actions', copy).inert = false;
      }
    }
  }
  copy.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-variant]');
    if (
      !link ||
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    choose(new URL(link.href));
  });
  addEventListener('popstate', () => choose(new URL(location.href), true));
}
enableVariantNavigation();

function controlledScroll() {
  const fine = matchMedia('(pointer:fine)');
  let target = 0,
    frame = 0,
    last = 0;
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function advance(now) {
    const elapsed = Math.min(50, now - last);
    last = now;
    target = Math.min(target, Math.max(0, root.scrollHeight - innerHeight));
    const remaining = target - scrollY;
    const done = Math.abs(remaining) < 1.5;
    const distance =
      Math.sign(remaining) * Math.max(1, Math.abs(remaining) * (1 - Math.exp(-elapsed / 65)));
    scrollTo({ top: done ? target : scrollY + distance, behavior: 'instant' });
    frame = done ? 0 : requestAnimationFrame(advance);
  }
  addEventListener(
    'wheel',
    (event) => {
      if (
        reduceMotion.matches ||
        !fine.matches ||
        event.ctrlKey ||
        event.shiftKey ||
        event.metaKey ||
        !event.deltaY ||
        event.defaultPrevented ||
        !event.cancelable ||
        Math.abs(event.deltaX) > 0 ||
        event.deltaMode === 2 ||
        (!event.deltaMode && Math.abs(event.deltaY) < 80)
      ) {
        stop();
        return;
      }
      for (let el = event.target; el && el !== document.body && el !== root; el = el.parentElement) {
        if (
          el.matches('input,select,textarea,.leaflet-container,[contenteditable]') ||
          (el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY))
        ) {
          stop();
          return;
        }
      }
      const limit = root.scrollHeight - innerHeight;
      if (limit <= 0) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 32 : 1);
      if (!frame || Math.sign(target - scrollY) !== Math.sign(delta)) target = scrollY;
      target = Math.max(0, Math.min(limit, target + delta));
      event.preventDefault();
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(advance);
      }
    },
    { passive: false },
  );
  for (const type of ['pointerdown', 'keydown', 'touchstart', 'resize', 'pagehide'])
    addEventListener(type, stop, { passive: true });
}
if (panel?.id !== 'team-panel') controlledScroll();
