'use strict';
function editor(action, body, label, extra = '') {
  return `<form method="post" class="form" data-editor="${action}" ${extra}>${body}<p class="error" role="alert"></p><button class="outline-button" type="submit">${label}</button></form>`;
}
function hidden(key, value) {
  return `<input name="${key}" type="hidden" value="${html(value)}">`;
}
function credentials() {
  return `<label>Current password<input type="password" name="password" autocomplete="current-password" required maxlength="128"></label>${state.user.mfa ? '<label>Authenticator code<input name="factor" autocomplete="one-time-code" required maxlength="16"></label>' : ''}`;
}
function addressForm(a = {}) {
  return editor(
    'address',
    `${hidden('id', a.id)}
    <label>Label<input name="label" value="${html(a.label)}" placeholder="Home" required maxlength="48"></label>
    <label>Shipping address<textarea name="address" minlength="8" required autocomplete="street-address" maxlength="500">${html(a.address)}</textarea></label>
    ${hidden('lat', a.lat)}${hidden('lng', a.lng)}
    <p class="form-note">Optional pin · Opening the map shares your IP and the visible area with OpenStreetMap. Type your full address separately.</p>
    <button type="button" class="text-link" data-map>Open map</button><div class="pin-map" hidden></div>
    <output aria-live="polite">${a.lat != null ? html(a.lat + ', ' + a.lng) : ''}</output>
    <button type="button" class="text-link" data-clear-pin ${a.lat == null ? 'hidden' : ''}>Remove pin</button>`,
    'Save address',
  );
}
async function loadMap(button) {
  const form = button.form,
    box = $('.pin-map', form);
  button.disabled = true;
  try {
    if (!$('#leaflet-css')) {
      const css = document.createElement('link');
      css.id = 'leaflet-css';
      css.rel = 'stylesheet';
      css.href = '/vendor/leaflet.css';
      document.head.append(css);
    }
    await import('/vendor/leaflet.js');
    const lat = $('[name="cf-lat"]', form),
      lng = $('[name="cf-lng"]', form);
    box.hidden = false;
    button.hidden = true;
    const map = L.map(box).setView(
      lat.value ? [+lat.value, +lng.value] : [24, 15],
      lat.value ? 14 : 2,
    );
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    const marker = L.marker(map.getCenter(), {
      draggable: true,
      icon: L.divIcon({ className: 'pin-dot', iconSize: [22, 22] }),
    });
    function pin(point) {
      const pos = point.wrap();
      marker.setLatLng(pos).addTo(map);
      lat.value = pos.lat.toFixed(6);
      lng.value = pos.lng.toFixed(6);
      $('output', form).textContent = lat.value + ', ' + lng.value;
      $('[data-clear-pin]', form).hidden = false;
    }
    if (lat.value) pin(map.getCenter());
    map.on('click', (event) => pin(event.latlng));
    marker.on('dragend', () => pin(marker.getLatLng()));
    const center = document.createElement('button');
    center.type = 'button';
    center.className = 'text-link';
    center.textContent = 'Place pin at map center';
    center.onclick = () => pin(map.getCenter());
    box.after(center);
    form.addEventListener('clear-pin', () => marker.remove());
    box.closest('details')?.addEventListener('toggle', () => map.invalidateSize());
    map.getContainer().focus();
  } catch (error) {
    button.disabled = false;
    button.hidden = false;
    toast('Map unavailable. You can still save the typed address.', true);
  }
}

async function renderWorkspace() {
  const root = $('#workspace');
  const [p, orders] = await Promise.all([api('/account/profile'), api('/orders')]);
  if (!root.isConnected) return;
  const user = state.user;
  root.replaceChildren(
    fragment(`<nav class="desk-tabs" aria-label="Account tools">
    <a href="#profile">Profile</a><a href="#sign-in">Sign-in details</a><a href="#addresses">Addresses</a><a href="#wallet">Wallet</a><a href="#security">Security</a><a href="#orders">History</a><a href="#privacy">Preferences</a>${user.role === 'shopper' ? '<a href="#seller">Sell on Cartfletch</a>' : ''}
    ${user.role === 'admin' || p.permissions.length ? '<a href="/admin">Administration</a>' : ''}
    ${user.seller ? '<a href="/vendor">Vendor studio</a>' : ''}</nav>
    <div class="desk-grid"><section id="profile" class="panel"><h2>Public name & contact</h2>
      ${p.avatar === 'approved' ? '<img class="portrait" src="/api/account/avatar" alt="Your profile picture">' : p.avatar ? `<p>Photo status · ${html(p.avatar)}</p>` : ''}
      <details><summary>Change private profile picture</summary>${editor('avatar', '<label>JPEG, PNG or WebP · up to 3 MB<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required></label>', 'Upload photo')}</details>
      ${editor(
        'profile',
        `<label>Display name<input name="name" required maxlength="70" value="${html(user.name)}"></label>
        <label>Username<input name="username" required minlength="3" maxlength="30" autocomplete="username" value="${html(p.username)}"></label>
        <label>Phone (optional)<input name="phone" type="tel" autocomplete="tel" value="${html(p.phone)}"></label>`,
        'Update profile',
      )}
    </section>
    <section id="sign-in" class="panel"><h2>Sign-in details</h2><p>${html(user.email)} · Primary</p><p class="form-note">Only your primary email works for sign-in and password resets. Changing it or your password signs out other devices.</p>
      ${p.contacts.map((c) => `<details><summary>${html(c.email)} · Verified</summary>${editor('contact', hidden('email', c.email) + `<label>Action<select name="operation"><option value="promote">Make primary</option><option value="remove-contact">Remove contact</option></select></label>` + credentials(), 'Confirm change')}</details>`).join('')}
      <details><summary>Add another email</summary>${editor('contact-start', '<label>Contact email<input name="email" type="email" required autocomplete="email"></label>' + credentials(), 'Send verification code')}</details>
      <details><summary>Change password</summary>${editor('password', credentials() + '<label>New password<input name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>', 'Change password')}</details>
    </section>
    <section id="addresses" class="panel"><h2>Address book</h2>
      ${p.addresses.map((a) => `<details><summary>${html(a.label)} ${a.preferred ? '· Default' : ''}</summary>${addressForm(a)}<div class="desk-tabs">${a.preferred ? '' : editor('address-default', hidden('id', a.id), 'Use by default')}${editor('address-delete', hidden('id', a.id), 'Delete address')}</div></details>`).join('')}
      <details><summary>Add address</summary>${addressForm()}</details></section>
    <section id="wallet" class="panel"><h2>Coupon wallet</h2><a href="/offers" class="text-link">Browse offers</a>
      ${p.wallet
        .map(
          (
            w,
          ) => `<article class="ticket"><h3>${html(w.code)} · ${w.percent}% off</h3><p>${money(w.minimum)} minimum · Used ${w.uses} of ${w.per_owner}</p><p>Ends ${html(new Date(w.ends).toLocaleDateString())}</p>
      ${w.reason ? `<p>${html(w.reason)}</p>` : `<a class="button" href="/cart?coupon=${encodeURIComponent(w.code)}">Apply to bag</a>`}
      ${editor('wallet', hidden('code', w.code) + hidden('remove', 'yes'), 'Remove')}</article>`,
        )
        .join('')}
      ${editor('wallet', '<label>Public or private code<input name="code" required maxlength="30"></label>', 'Save code')}</section>
    </div><section class="panel" id="orders"><h2>Recent orders</h2>${
      orders
        .slice(0, 5)
        .map(
          (o) =>
            `<a class="desk-row" href="/orders/${html(o.id)}">${date(o.created)} · ${html(o.status)} · ${money(o.total)}</a>`,
        )
        .join('') || '<p>Your orders will appear here after checkout.</p>'
    }
    <nav class="desk-tabs"><a href="/orders">Full history</a><a href="/tracking">Track order</a><a href="/returns">Returns</a></nav></section>`),
  );
  const navigation = root.querySelector('nav');
  const current = root.parentElement.querySelector(':scope > .desk-tabs');
  if (current) current.replaceWith(navigation);
  else root.parentElement.prepend(navigation);
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
async function addressPicker() {
  const field = $('[name="cf-address"]', panel);
  const { addresses } = await api('/account/profile');
  if (!addresses.length || !field?.isConnected) return;
  field.parentElement.before(
    fragment(
      `<label>Saved address<select data-address><option value="">Enter manually</option>${addresses.map((a) => `<option value="${html(a.id)}">${html(a.label)}</option>`).join('')}</select></label>`,
    ),
  );
  const choice = $('[data-address]', panel);
  choice.onchange = () =>
    (field.value = addresses.find((a) => a.id === choice.value)?.address || '');
  if (!field.value) {
    choice.value = addresses[0].id;
    choice.onchange();
  }
}

async function serviceOrders() {
  const returns = panel.id === 'returns-panel',
    orders = await api('/orders');
  const id = new URLSearchParams(location.search).get('order') || orders[0]?.id;
  const steps = returns
    ? [
        ['Choose an item', 'Only delivered items are eligible. Find the order in your history.'],
        ['Check the quantity', 'Tell us why you’re returning it. You can submit one request per item, even for a partial return.'],
        ['Follow the review', 'Approved refunds appear on the original order. No payment or shipping is needed.'],
      ]
    : [
        ['Confirmed', 'Each shop receives its part of your order.'],
        ['Packed and shipped', 'Follow each parcel separately using the shipment reference.'],
        ['Delivered', 'You can now review items or request a return from your order.'],
      ];
  const info = `<aside class="service-steps"><h2>${returns ? 'How returns work' : 'Shipment stages'}</h2>
    <ol>${steps.map(([label, text]) => `<li><strong>${label}</strong><p>${text}</p></li>`).join('')}</ol>
    ${returns ? '<a class="text-link" href="/warranty">Faulty or damaged item? →</a>' : '<a class="text-link" href="/support">Ask about a delivery →</a>'}</aside>`;
  if (!orders.length) {
    const action = state.user
      ? '<p>Your purchases will appear here after checkout.</p><a class="button" href="/shop">Explore the collection →</a>'
      : '<p>Sign in to see your orders. For a guest purchase, use the browser you checked out with.</p><a class="button" href="/account">Sign in to find orders →</a>';
    panel.replaceChildren(fragment(`<div class="care-layout">${info}
      <section class="order-prompt"><h2>No orders here yet.</h2>${action}</section></div>`));
    return;
  }
  const o = orders.some((o) => o.id === id) ? await api('/orders/' + encodeURIComponent(id)) : null;
  const lines = o?.items
    .map((p) => {
      const existing = o.returns.find((r) => r.product === p.product);
      return `<article class="ticket"><p>${html(p.seller)}</p><h3>${html(p.name)}</h3><p>${p.qty} × ${money(p.price)} · ${html(p.status)}</p>
      ${returns ? (existing ? `<p>Return · ${existing.qty} · ${html(existing.status)}</p>` : p.status === 'delivered' ? editor('returns', hidden('order', id) + hidden('product', p.product) + `<label>Quantity<input type="number" name="qty" min="1" max="${p.qty}" value="1" required></label><label>Reason<textarea name="reason" minlength="5" maxlength="500" placeholder="Tell us why you’re returning this item" required></textarea></label><p class="form-note">Check the quantity before sending. Each item can be returned only once.</p>`, 'Request return') : '<p>Available after delivery</p>') : `<button class="text-link" data-add="${html(p.product)}">Buy again</button>`}</article>`;
    })
    .join('');
  panel.replaceChildren(
    fragment(`<div class="care-layout"><div><section class="history-picker"><h2>Order history</h2>
    ${orders.length > 4 ? '<label>Find an order<input type="search" data-list-filter placeholder="Order code, date or total"></label><p id="history-empty" hidden>No orders match your search.</p>' : ''}<div>
    ${orders.map((item) => `<a class="desk-row" ${item.id === id ? 'aria-current="page"' : ''} href="?order=${html(item.id)}"><span>${date(item.created)}</span> <strong>${html(item.id.slice(0, 8).toUpperCase())}</strong> <span>${money(item.total)}</span></a>`).join('')}</div></section>${info}</div>
    <section class="panel">${
      o
        ? `<h2>Order ${html(id.slice(0, 8).toUpperCase())}</h2><p>${html(o.status)} · ${money(o.total)}</p>
      <nav class="desk-tabs"><a href="/orders/${html(id)}">Receipt</a><a href="/${returns ? 'tracking' : 'returns'}?order=${html(id)}">${returns ? 'Track order' : 'Returns'}</a></nav>
      ${returns ? '' : o.shipments.map((s) => `<article class="ticket"><h3>${html(s.seller)}</h3><p>${html(s.tracking)}</p><ol class="shipment-events" aria-label="Shipment progress">${s.events.map((e) => `<li>${html(e.status)} · ${stamp(e.created)}</li>`).join('')}</ol></article>`).join('')}${lines}`
        : '<h2>Order unavailable</h2><p>Choose a different order from your history.</p>'
    }</section></div>`),
  );
}

function staffSections(data, view) {
  const decision = (a, b) =>
    `<label>Decision<select name="status"><option>${a}</option><option>${b}</option></select></label>`;
  const confirmOwner =
    '<label>Confirm your password<input type="password" name="password" required autocomplete="current-password" maxlength="128"></label>';
  if (view === 'team' && data.team) {
    const grant = editor(
      'grant',
      `<label>Verified account email<input type="email" name="email" autocomplete="off" placeholder="name@shop.com" required></label>
          <label>Workspace<select name="permission">${data.permissions.map((p) => `<option value="${html(p)}">${html(deskNames[p])}</option>`).join('')}</select></label>
          ${confirmOwner}<p>Granting access signs this person out on all devices. They’ll verify their email again at sign-in.</p>`,
      'Grant access',
    );
    const members = data.team
      .map(
        (t) => `<details class="permission-row"><summary class="setting-row">
      <span class="setting-icon">${deskIcon(t.permission)}</span><span><strong>${html(t.email)}</strong><small>${html(deskNames[t.permission])}</small></span>${deskIcon('down')}</summary>
      ${editor('grant', hidden('email', t.email) + hidden('permission', t.permission) + hidden('revoke', 'yes') + confirmOwner, 'Revoke access')}</details>`,
      )
      .join('');
    return `<div class="team-grid"><section class="panel"><h2>Grant workspace access</h2>${grant}</section>
      <section class="panel"><div class="pane-title"><h2>Permissions <span>${data.team.length}</span></h2></div>
      ${members || deskEmpty('team')}</section></div>`;
  }
  if (!data.permissions.includes(view === 'trash' ? 'catalog' : view))
    return '<p>You do not have this permission.</p>';
  if (view === 'vendors')
    return data.vendors
      .map(
        (v) => `<article class="desk-row vendor-row">
      <div class="vendor-brand"><span class="setting-icon">${deskIcon('vendors')}</span><div><h3>${html(v.seller)}</h3><small>${v.total} listings</small></div></div>
      ${deskStatus(v.status, v.status === 'approved')}
    ${editor('vendor', hidden('seller', v.seller) + hidden('previous', v.status) + hidden('status', v.status === 'approved' ? 'suspended' : 'approved'), v.status === 'approved' ? 'Suspend' : 'Approve')}</article>`,
      )
      .join('');
  if (view === 'catalog' || view === 'trash') {
    const trash = view === 'trash';
    if (!data.products.length) return deskEmpty(view);
    return (
      `<div class="pane-title listing-header"><h2>${trash ? 'Removed listings' : 'Product listings'}</h2>
      <label>${deskIcon('search')}<input type="search" data-list-filter aria-label="Find a listing" placeholder="Product, code or shop"></label></div>
      <p id="listing-count" role="status">${data.products.length} listings</p>` +
      data.products
        .map(
          (p) => `<article class="desk-row listing-row">
        <img loading="lazy" width="54" height="54" src="/images/${html(p.image)}.jpg" alt="">
        <div><small>${html(p.seller)} · ${html(p.short_code)}</small><h3>${html(p.name)}</h3>
        </div>
        ${trash ? `<small>Removed ${stamp(p.removed_at)}</small>` : deskStatus(p.active ? 'Published' : 'Hidden', p.active)}
        ${
          p.locked
            ? '<span class="row-lock">In review · Refresh to check</span>'
            : `<form method="post" class="listing-actions" data-editor="catalog">
          ${hidden('id', p.id)}${hidden('version', p.version)}${hidden('active', p.active ? 'no' : 'yes')}
          ${
            trash
              ? '<button class="outline-button" type="submit" data-action="restore">Restore</button>'
              : `<button class="outline-button" type="submit" data-action="catalog">${p.active ? 'Hide' : 'Publish'}</button>
            <button class="trash-action" type="submit" data-action="trash">${deskIcon('trash')}Move to Trash</button>`
          }
          <p class="error" role="alert"></p></form>`
        }
      </article>`,
        )
        .join('')
    );
  }
  if (view === 'fulfillment')
    return data.lines
      .map((l) => {
        const next = {
          confirmed: 'packed',
          picked: 'packed',
          packed: 'shipped',
          shipped: 'delivered',
        }[l.status];
        return `<article class="desk-row shipment-row"><div><small>${html(l.seller)} · ${html(l.order_id.slice(0, 8))}</small><h3>${l.qty} × ${html(l.name)}</h3></div>${deskStatus(l.status, l.status === 'shipped')}
      ${editor('fulfillment', hidden('order', l.order_id) + hidden('product', l.product) + hidden('status', next), 'Mark ' + next)}</article>`;
      })
      .join('');
  if (view === 'support')
    return (
      data.tickets
        .filter((t) => t.status === 'open')
        .map(
          (t) => `<article class="ticket"><h3>${html(t.subject)}</h3><p>${html(t.message)}</p>
    ${editor('ticket', hidden('id', t.id) + '<label>Reply<textarea name="response" required minlength="5" maxlength="2000"></textarea></label>', 'Reply and close')}</article>`,
        )
        .join('') +
      data.returns
        .map(
          (r) =>
            `<article class="ticket"><h3>Return · ${r.qty} units</h3><p>${html(r.reason)}</p>${editor('return', hidden('id', r.id) + decision('approved', 'rejected'), 'Review return')}</article>`,
        )
        .join('') +
      data.disputes
        .filter((d) => d.status === 'open')
        .map(
          (d) =>
            `<article class="ticket"><h3>Dispute</h3><p>${html(d.reason)}</p>${editor('dispute', hidden('id', d.id) + decision('upheld', 'rejected') + '<label>Resolution<textarea name="resolution" required minlength="5" maxlength="1000"></textarea></label>', 'Resolve dispute')}</article>`,
        )
        .join('')
    );
}
async function runEditor(form, submitter) {
  let action = form.dataset.editor;
  const values = readForm(form);
  if (action === 'avatar') {
    const file = values.photo;
    const res = await fetch('/api/account/avatar', {
      method: 'POST',
      body: file,
      headers: { 'Content-Type': file.type, 'X-CSRF-Token': state.csrf },
    });
    if (!res.ok) throw Error((await res.json()).error || 'Photo upload failed.');
    for (let i = 0; i < 6; i++) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      if (!['queued', 'scanning'].includes((await api('/account/profile')).avatar)) break;
    }
  } else if (action === 'returns') {
    await api('/returns', { ...values, qty: Number(values.qty) });
    await serviceOrders();
    toast('Return requested.');
    return;
  } else if (panel.id === 'team-panel') {
    await saveDeskRow(form, action, values, submitter);
    return;
  } else {
    if (action === 'address') {
      for (const key of ['lat', 'lng'])
        values[key] = values[key] === '' ? null : Number(values[key]);
    }
    if (action === 'contact') action = values.operation;
    const result = await api('/account/manage/' + action, values);
    if (action === 'contact-start') {
      const parent = form.parentElement;
      form.replaceWith(
        fragment(
          editor(
            'contact-confirm',
            hidden('challengeId', result.challengeId) +
              '<label>Code sent to ' +
              html(values.email) +
              '<input name="code" required autocomplete="one-time-code" inputmode="numeric"></label>',
            'Verify email',
          ),
        ),
      );
      $('input[name="cf-code"]', parent).focus();
      return;
    }
  }
  if (action === 'profile' || action === 'promote') {
    state = await api('/session');
    updateHeader();
    renderAccount();
  } else await renderWorkspace();
  toast('Account updated.');
}
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.dataset.editor) return;
  event.preventDefault();
  const submit = $('button[type=submit]', form);
  if (form.getAttribute('aria-busy') === 'true') return;
  if (submit.disabled) return;
  form.setAttribute('aria-busy', 'true');
  submit.disabled = true;
  try {
    await runEditor(form, event.submitter);
  } catch (error) {
    $('.error', form).textContent = error.message;
  } finally {
    form.removeAttribute('aria-busy');
    submit.disabled = false;
  }
});
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-map],[data-clear-pin],[data-wallet]');
  if (!button) return;
  if (button.hasAttribute('data-map')) return loadMap(button);
  if (button.hasAttribute('data-clear-pin')) {
    const form = button.form;
    $('[name="cf-lat"]', form).value =
      $('[name="cf-lng"]', form).value =
      $('output', form).textContent =
        '';
    button.hidden = true;
    form.dispatchEvent(new Event('clear-pin'));
    return;
  }
  try {
    await ready;
    if (!state.user) {
      location.assign('/account#wallet');
      return;
    }
    await api('/account/manage/wallet', { code: button.dataset.wallet });
    button.textContent = 'Saved to wallet';
  } catch (error) {
    toast(error.message, true);
  }
});
document.addEventListener('input', (event) => {
  const input = event.target;
  if (!input.matches('#faq-filter,[data-list-filter]')) return;
  const rows = $$(input.id === 'faq-filter' ? '.reading details' : '.desk-row');
  rows.forEach(
    (row) =>
      (row.hidden = !row.textContent.toLowerCase().includes(input.value.trim().toLowerCase())),
  );
  const count = $('#listing-count');
  if (count) count.textContent = rows.filter((row) => !row.hidden).length + ' matching listings';
  if (input.id === 'faq-filter') $('#faq-empty').hidden = rows.some((r) => !r.hidden);
  const historyEmpty = $('#history-empty');
  if (historyEmpty) historyEmpty.hidden = rows.some((r) => !r.hidden);
});
