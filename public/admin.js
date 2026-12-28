'use strict';

let adminView = location.pathname.split('/')[2] || 'overview';
const deskNames = {
  overview: 'Overview',
  catalog: 'Catalog',
  trash: 'Trash',
  vendors: 'Vendors',
  fulfillment: 'Fulfillment',
  support: 'Support',
  team: 'Team access',
  operations: 'Owner tools',
  security: 'Account security',
  storefront: 'View storefront',
};
const deskPaths = {
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  email: 'M2 5h20v14H2zM2 6l10 7 10-7',
  device: 'M3 4h18v13H3zM8 21h8M12 17v4',
  phone:
    'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M11 19h2M9 10l2 2 4-4',
  guide: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  catalog: 'M12 2 2 7.5v10L12 23l10-5.5v-10L12 2Zm0 11L2 7.5M12 13l10-5.5M12 13v10M7 5l10 5.5',
  vendors:
    'M4 11v10h16V11M3 4h18l1 5a3.3 3.3 0 0 1-6.6 0 3.4 3.4 0 0 1-6.8 0A3.3 3.3 0 0 1 2 9l1-5ZM9 21v-6h6v6',
  fulfillment:
    'M2 17V5h13v12H8m7-9h4l3 5v4h-2m-5 0h1M8 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m13 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  support:
    'M4 13v-2a8 8 0 0 1 16 0v6q0 4-5 4h-3M4 11h3v7H4q-2 0-2-2v-3q0-2 2-2Zm16 0h-3v7h3q2 0 2-2v-3q0-2-2-2Z',
  team: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m0-17a4 4 0 0 1 0 8m2 2q4 1 4 6',
  security: 'M12 2 3 6v5q1 8 9 11 8-3 9-11V6l-9-4ZM8 12l3 3 5-6',
  operations: 'M3 6h7m4 0h7M3 12h13m4 0h1M3 18h2m4 0h12M10 4h4v4h-4zM16 10h4v4h-4zM5 16h4v4H5z',
  storefront: 'M6 18 18 6M7 6h11v11',
  signout: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  date: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  close: 'M6 6l12 12M18 6 6 18',
  down: 'M6 9l6 6 6-6',
  refresh: 'M20 4v6h-6M4 20v-6h6M4 9a8 8 0 0 1 15-2l1 3M4 14l1 3a8 8 0 0 0 15-2',
};
const deskIcon = (key) =>
  `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${deskPaths[key]}"/></svg>`;
const deskLink = (key) => {
  const url =
    {
      overview: '/admin',

      storefront: '/',
    }[key] || '/admin/' + key;
  return `<a href="${url}" ${key === 'storefront' ? 'target="_blank" rel="noopener"' : 'data-desk="' + key + '"'} ${adminView === key ? 'aria-current="page"' : ''}>${deskIcon(key)}${deskNames[key]}</a>`;
};
const tool = (id) => document.getElementById(id);
const finderDialog = tool('admin-finder');
let reportDays = '30';
let dashboardRequest = 0;
let activeScope;
let checkingAccess = false;

function scopeKey({ permissions, owner, expires }) {
  return JSON.stringify([permissions, owner, expires]);
}
function lockDesk() {
  dashboardRequest++;
  activeScope = null;
  panel.inert = false;
  finderDialog.close();
  tool('desk-confirm').close();
  tool('admin-nav').replaceChildren();
  tool('admin-profile').replaceChildren();
  tool('admin-search').disabled = true;
  tool('admin-search').onclick = null;
  operationsData = null;
  panel.replaceChildren(
    fragment(`<section class="panel"><h1>Workspace locked</h1>
    <p>Sign in again to verify your staff access.</p>
    <a class="button" href="/account?next=%2Fadmin">Sign in for staff access</a></section>`),
  );
}
async function recheckAccess() {
  if (document.hidden || !activeScope || checkingAccess) return;
  checkingAccess = true;
  try {
    const current = await api('/team/access?section=' + adminView);
    if (scopeKey(current) !== activeScope) lockDesk();
  } catch (error) {
    if ([401, 403].includes(error.status)) lockDesk();
    else toast('Unable to check staff access. Reconnecting…', true);
  } finally {
    checkingAccess = false;
  }
}
document.addEventListener('visibilitychange', recheckAccess);
setInterval(recheckAccess, 60000);

function adminFrame(data) {
  const tabs = ['overview', 'catalog', 'vendors', 'fulfillment', 'support'].filter(
    (key) => key === 'overview' || data.permissions.includes(key),
  );
  if (data.permissions.includes('catalog')) tabs.push('trash');
  const management = data.owner ? ['team', 'operations', 'security'] : ['security'];
  const links = [...tabs, ...management, 'storefront'];
  const name = html(state.user.name);
  const expiry = new Date(data.expires).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  tool('admin-nav').replaceChildren(
    fragment(`
    <nav aria-label="Admin sections"><h2>Workspace</h2>${tabs.map(deskLink).join('')}
    <h2>Management</h2>${management.map(deskLink).join('')}</nav>
    <div class="rail-end"><div class="rail-art" aria-hidden="true"><i></i><i></i><i></i></div>
    ${deskLink('storefront')}
    <button data-logout>${deskIcon('signout')}Sign out</button></div>`),
  );
  tool('admin-profile').replaceChildren(
    fragment(`<details><summary aria-label="Account menu">
    <span class="monogram">${html(
      state.user.name
        .split(' ')
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
        .toUpperCase(),
    )}</span>
    <span>${name}<small>${data.owner ? 'Owner' : 'Subadmin'}</small></span>${deskIcon('down')}</summary>
    <div class="profile-menu"><p>Session ends at ${html(expiry)}</p>${deskLink('security')}
    <button data-logout>${deskIcon('signout')}Sign out</button></div></details>`),
  );
  const searchButton = tool('admin-search');
  searchButton.replaceChildren(
    fragment(`${deskIcon('search')}<span>Search workspace</span><kbd>Ctrl K</kbd>`),
  );
  searchButton.onclick = () => {
    finderDialog.replaceChildren(
      fragment(`<div>${deskIcon('search')}<input aria-label="Find a workspace page" placeholder="Find a page…" type="search">
      <button aria-label="Close search">${deskIcon('close')}</button></div><nav aria-label="Search results"></nav>`),
    );
    const input = $('input', finderDialog);
    const results = $('nav', finderDialog);
    input.oninput = () => {
      const query = input.value.trim().toLowerCase();
      const filtered = links.filter((k) => (deskNames[k] + ' ' + k).toLowerCase().includes(query));
      results.replaceChildren(
        fragment(filtered.map(deskLink).join('') || '<p>No pages found.</p>'),
      );
    };
    input.oninput();
    finderDialog.onclick = (event) => {
      const storeLink = event.target.closest('a[href="/"]');
      if (storeLink) {
        storeLink.target = '_blank';
        storeLink.rel = 'noopener';
        finderDialog.close();
      }
    };
    finderDialog.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finderDialog.close();
        return;
      }
      const choices = $$('a', results);
      if (e.key === 'Enter' && e.target === input) choices[0]?.click();
      if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        const index = choices.indexOf(e.target) + (e.key === 'ArrowUp' ? -1 : 1);
        (choices[index] || input).focus();
      }
    };
    $('button', finderDialog).onclick = () => finderDialog.close();
    finderDialog.showModal();
    input.focus();
  };
}
document.addEventListener('click', (event) => {
  if (!tool('admin-profile').contains(event.target))
    $('#admin-profile details')?.removeAttribute('open');
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (!finderDialog.open && !tool('desk-confirm').open) tool('admin-search').click();
  }
  if (event.key === 'Escape') {
    $('#admin-profile details')?.removeAttribute('open');
  }
});
