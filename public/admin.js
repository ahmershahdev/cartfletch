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

const reportFormat = (value, key) =>
  ['sales', 'average'].includes(key) ? money(value) : value.toLocaleString('en-US');
const reportTime = (time, options) =>
  new Date(time).toLocaleString('en-US', { timeZone: 'UTC', ...options });
const dayLabel = (time) => reportTime(time, { month: 'short', day: 'numeric' });
const totalFor = (series) => {
  const sum = (key) => series.reduce((total, p) => total + p[key], 0);
  const sales = sum('sales'),
    orders = sum('orders');
  return { sales, orders, units: sum('units'), average: orders ? sales / orders : 0 };
};
function kpis(report) {
  const stats = totalFor(report.series);
  const prev = report.previous;
  const names = {
    sales: 'Net receipts',
    orders: 'Orders',
    units: 'Units sold',
    average: 'Avg. order value',
  };
  const details = {
    sales: 'After refunds',
    orders: 'Excludes cancellations',
    units: 'Across all categories',
    average: 'Net per order',
  };
  return `<div class="admin-stats">${Object.keys(names)
    .map((key) => {
      const previous = prev && (key === 'average' ? prev.sales / prev.orders : prev[key]);
      const pct = previous > 0 ? (stats[key] / previous - 1) * 100 : null;
      const caption =
        pct === null
          ? details[key]
          : `<b class="${pct < 0 ? 'negative' : 'positive'}">${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%</b> vs. prior ${report.days} days`;
      return `<article class="metric" data-metric="${key}"><h2>${names[key]}</h2>
      <strong>${reportFormat(stats[key], key)}</strong><p>${caption}</p>
      <div aria-hidden="true" class="metric-art"><i></i><i></i><i></i></div></article>`;
    })
    .join('')}</div>`;
}
const chartLabels = { sales: 'Net receipts', orders: 'Orders', units: 'Units sold' };
function lineChart(report, key) {
  const series = report.series;
  const hasOrders = series.some((row) => row.orders);
  const max = Math.max(...series.map((row) => row[key]), 1);
  const unit = Math.pow(10, Math.floor(Math.log10(max / 4)));
  const tick = Math.ceil(max / 4 / unit) * unit;
  const scale = Math.max(tick, key === 'sales' ? 25 : 1) * 4;
  const x = (index) => (series.length === 1 ? 300 : (index * 600) / (series.length - 1));
  const y = (amount) => 200 - (amount / scale) * 200;
  const values = series.map((row, i) => [x(i), y(row[key])]);
  const d = values
    .map(([a, b], i) => {
      if (!i) return `M${a} ${b}`;
      const [p, q] = values[i - 1],
        mid = (a + p) / 2;
      return `C${mid} ${q} ${mid} ${b} ${a} ${b}`;
    })
    .join(' ');
  const label = (ms) =>
    report.step === 86400000
      ? dayLabel(ms)
      : reportTime(ms, {
          hourCycle: 'h23',
          hour: '2-digit',
          minute: '2-digit',
          ...(report.step === 1000 ? { second: '2-digit' } : {}),
        });
  const fmt = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const axis = (n) => (key === 'sales' ? '$' + fmt.format(n / 100) : fmt.format(n));
  const index = series.findIndex((p) => p[key] === max);
  const mean = totalFor(series)[key] / series.length;
  const labels = Math.min(series.length, 5);
  const chart = tool('sales-plot');
  const bucket = { 1000: 'second', 60000: 'minute', 3600000: 'hour', 86400000: 'day' }[report.step];
  chart.replaceChildren(
    fragment(`<div class="plot-sub" aria-live="polite"><span>${chartLabels[key]} per ${bucket}</span>
    <span>Average ${reportFormat(key === 'sales' ? mean : +mean.toFixed(1), key)}</span></div>
    <div class="plot"><div class="ticks">${[4, 3, 2, 1, 0].map((i) => `<span>${axis((i * scale) / 4)}</span>`).join('')}</div>
    <div class="graph">
    <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="chart-fill" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop stop-color="currentColor" stop-opacity=".26"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
      <path d="M0 0H600M0 50H600M0 100H600M0 150H600M0 200H600" stroke="var(--line)" stroke-dasharray="4 4" fill="none"/>
      <path d="${d} L${x(series.length - 1)} 200 L${x(0)} 200Z" fill="url(#chart-fill)"/>
      <path d="M0 ${y(mean)}H600" stroke="var(--muted)" stroke-dasharray="6 5" opacity=".7"/>
      <path class="trend-line" d="${d}" fill="none" stroke="currentColor" stroke-width="3" vector-effect="non-scaling-stroke"/>
    </svg>
    <div class="chart-point"></div><output class="chart-note"></output>
    <input type="range" aria-label="Explore ${chartLabels[key]} by ${bucket}" min="0" max="${series.length - 1}" value="${Math.max(index, 0)}">
    </div>
    <div class="dates" data-count="${labels}">${Array.from({ length: labels }, (_, i) => `<span>${label(series[Math.round(((series.length - 1) * i) / Math.max(labels - 1, 1))].time)}</span>`).join('')}</div></div>
    <p class="time-note">${!hasOrders ? 'No sales recorded in this period' : report.step === 86400000 ? 'Daily totals' : dayLabel(series[0].time) + ' · Active interval'} · UTC</p>`),
  );
  const slider = $('input', chart),
    note = $('output', chart),
    dot = $('.chart-point', chart);
  function highlight(i) {
    const [a, b] = values[i];
    dot.style.left = a / 6 + '%';
    dot.style.top = b / 2 + '%';
    const title = label(series[i].time) + ' · ' + reportFormat(series[i][key], key);
    note.textContent = title;
    note.style.left = `clamp(72px, ${a / 6}%, 100% - 72px)`;
    note.style.top = b / 2 + '%';
    slider.setAttribute('aria-valuetext', title);
  }
  slider.oninput = () => highlight(+slider.value);
  slider.onpointermove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const { left, width } = slider.getBoundingClientRect();
    slider.value = Math.round(((e.clientX - left) / width) * (series.length - 1));
    highlight(+slider.value);
  };
  highlight(+slider.value);
}
function categoryRing({ categories, series }) {
  const total = totalFor(series).units;
  const palette = ['#7154ee', '#31b9bd', '#ffad52', '#ea789e', '#719bea', '#779b5e'];
  const groups = categories.slice(0, 5);
  if (categories.length > 5)
    groups.push({
      category: 'Other',
      units: categories.slice(5).reduce((sum, c) => sum + c.units, 0),
    });
  const point = (a, r) => `${150 + r * Math.cos(a)} ${95 + r * 0.79 * Math.sin(a)}`;
  let angle = -Math.PI * 0.73;
  const wedges = groups
    .map(({ units }, i) => {
      const arc = (Math.PI * 2 * units) / total;
      const start = angle;
      angle += arc;
      const end = angle - Math.min(0.033, arc * 0.1);
      const big = +(end - start > Math.PI);
      const d = `M${point(start, 108)}A108 85.32 0 ${big} 1 ${point(end, 108)}L${point(end, 67)}A67 52.93 0 ${big} 0 ${point(start, 67)}Z`;
      return `<path d="${d}" fill="${palette[i]}"/>`;
    })
    .join('');
  return `<article class="analytics-card mix"><h2>Category mix</h2>
    ${
      total
        ? `<svg class="ring" viewBox="0 0 300 210" role="img" aria-label="${total} units sold by category">
      <defs><linearGradient id="ring-light" x2=".3" y2="1">
        <stop stop-color="#fff" stop-opacity=".36"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>
        <stop offset="1" stop-color="#110753" stop-opacity=".12"/></linearGradient></defs>
      ${Array.from({ length: 9 }, (_, i) => `<g transform="translate(0 ${18 - 2 * i})">${wedges}</g>`).join('')}
      <path fill="#150849" opacity=".32" d="M42 95a108 85.32 0 0 0 216 0v18a108 85.32 0 0 1-216 0Z"/>
      ${wedges}${wedges.replaceAll(/fill="[^"]+"/g, 'fill="url(#ring-light)" stroke="#fff" stroke-opacity=".24"')}
      <text x="150" y="98" text-anchor="middle">${total.toLocaleString()}</text>
      <text x="150" y="117" text-anchor="middle">Units sold</text></svg>
    <ul>${groups
      .map(
        (
          row,
          i,
        ) => `<li><svg width="11" height="11" aria-hidden="true"><circle cx="5.5" cy="5.5" r="5" fill="${palette[i]}"/></svg>
      ${html(row.category)}<span>${row.units.toLocaleString()}</span><b>${((100 * row.units) / total).toFixed(1)}%</b></li>`,
      )
      .join('')}</ul>`
        : '<p>No items sold in this period.</p>'
    }</article>`;
}
function salesOverview(report) {
  const products = report.products
    .map(
      (p) => `<li><img width="44" height="44" src="/images/${html(p.image)}.jpg" alt="">
    <span>${html(p.name)}<small>${html(p.category)}</small></span><strong>${p.units} sold</strong></li>`,
    )
    .join('');
  const orders = report.orders
    .map(
      (
        o,
      ) => `<li><span>#${html(o.code.toUpperCase())}<small>${dayLabel(Date.parse(o.created.replace(' ', 'T') + 'Z'))}</small></span>
    <span class="order-state">${html(o.status)}</span><strong>${money(o.total)}</strong></li>`,
    )
    .join('');
  return `${kpis(report)}<div class="analytics-grid">
    <article class="analytics-card trend"><div class="card-head"><h2>Sales performance</h2>
    <select aria-label="Chart metric" id="select-metric">${Object.entries(chartLabels)
      .map(([k, v]) => `<option value="${k}">${v}</option>`)
      .join('')}</select>
    </div><div id="sales-plot"></div></article>${categoryRing(report)}
    <article class="analytics-card activity"><div class="card-head"><h2>Recent orders</h2>${deskLink('fulfillment')}</div>
    <ul class="recent-orders">${orders || '<li>No orders in this period.</li>'}</ul></article>
    <article class="analytics-card activity"><div class="card-head"><h2>Top products</h2>${deskLink('catalog')}</div>
    <ul>${products || '<li>No sales in this period.</li>'}</ul></article>
    </div>`;
}
function exportSales(report) {
  const lines = [
    'Time (UTC),Net receipts (USD),Orders,Units sold',
    ...report.series.map((p) =>
      [new Date(p.time).toISOString(), (p.sales / 100).toFixed(2), p.orders, p.units].join(','),
    ),
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.download = `cartfletch-${report.days}d.csv`;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function renderTeam() {
  if (!state.user) return lockDesk();
  const request = ++dashboardRequest;
  const metric = tool('select-metric')?.value || 'sales';
  panel.setAttribute('aria-busy', 'true');
  try {
    const data = await api(`/team?section=${adminView}&days=${reportDays}`);
    if (request !== dashboardRequest) return;
    activeScope = scopeKey(data);
    adminFrame(data);
    document.title = deskNames[adminView] + ' · Administration | Cartfletch';
    for (const link of $$('a[href="/"]', tool('admin-rail'))) link.target = '_blank';
    const report = data.report;
    const crossYear =
      report &&
      new Date(report.start).getUTCFullYear() !== new Date(report.end - 1).getUTCFullYear();
    const range = report
      ? `<span>${dayLabel(report.start)}${crossYear ? ', ' + new Date(report.start).getUTCFullYear() : ''} – ${dayLabel(report.end - 1)}, ${new Date(report.end - 1).getUTCFullYear()} · UTC</span>`
      : '';
    const controls = report
      ? `<label>${deskIcon('date')}<select id="date-range" aria-label="Reporting period">
      ${[7, 14, 30, 90].map((d) => `<option value="${d}" ${d === report.days ? 'selected' : ''}>Last ${d} days</option>`).join('')}</select></label>
      <button id="admin-export">${deskIcon('download')}Export CSV</button>`
      : '';
    const delegated =
      adminView === 'overview'
        ? `<h2>Your workspaces</h2>
      ${data.permissions.map((k) => `<div class="desk-row">${deskLink(k)}</div>`).join('')}`
        : '';
    panel.replaceChildren(
      fragment(`<div class="admin-heading">
      <div><h1 tabindex="-1">${deskNames[adminView]}</h1>${range}</div>
      <div class="admin-actions"><button id="admin-refresh" aria-label="Refresh dashboard" title="Refresh">${deskIcon('refresh')}</button>${controls}</div>
      </div>${deskGuide(data.owner)}${deskContent(data, delegated)}`),
    );
    const reload = async (id) => {
      try {
        await renderTeam();
        tool(id)?.focus({ preventScroll: true });
      } catch (error) {
        toast(error.message, true);
      }
    };
    tool('admin-refresh').onclick = () => reload('admin-refresh');
    if (adminView === 'operations') await renderOperations();
    if (adminView === 'security') await renderAccountExtras();
    if (request !== dashboardRequest) return;
    if (report) {
      tool('date-range').onchange = (event) => {
        reportDays = event.target.value;
        reload('date-range');
      };
      tool('admin-export').onclick = () => exportSales(report);
      tool('select-metric').value = metric;
      tool('select-metric').onchange = (event) => lineChart(report, event.target.value);
      lineChart(report, metric);
    }
  } catch (error) {
    if (request !== dashboardRequest) return;
    if ([401, 403].includes(error.status)) {
      lockDesk();
      return;
    }
    if (tool('date-range'))
      tool('date-range').value = reportDays = $('option[selected]', tool('date-range')).value;
    throw error;
  } finally {
    if (request === dashboardRequest) panel.removeAttribute('aria-busy');
  }
}

const deskGuides = {
  overview: [
    'Read the numbers',
    'Net receipts include shipping and tax, less refunds. Canceled orders stay in the order list but do not count toward the totals.',
    'Choose a date range, then switch the chart between receipts, orders and units. Use the arrow keys on the graph to read each point. Export CSV downloads those points in UTC.',
  ],
  catalog: [
    'Manage a listing',
    'Hide takes a listing off the storefront. Publish makes it available again if the shop is approved. Moving it to Trash keeps its order history.',
    'Search by product, code or shop. Opening a confirmation reserves that listing for up to 90 seconds. Refresh to check for changes before retrying a locked row.',
  ],
  trash: [
    'Restore a listing',
    'Trash keeps removed listings out of the catalog and storefront. Order lines, reviews and stock records are preserved.',
    'Restore returns a listing to Catalog as hidden. Check the price, stock and shop approval there before publishing it again.',
  ],
  vendors: [
    'Review a shop',
    'Pending shops can prepare listings. Approval publishes their queued listings. Suspension hides published listings from shoppers.',
    'Check the shop name and listing count before confirming. Approving a suspended shop reopens its queued listings.',
  ],
  support: [
    'Resolve a case',
    'A reply closes the ticket. Approve a return only after verifying the item and quantity. Approval records a sandbox refund.',
    'For disputes, choose the outcome and explain the decision. Check your response before confirming. Closed cases leave this queue.',
  ],
  fulfillment: [
    'Move an order forward',
    'Each row is one product in an order. Match the order code, shop and quantity before updating it.',
    'Mark items packed after preparation, shipped at handoff and delivered on receipt. Each update advances tracking for the shopper.',
  ],
  team: [
    'Delegate access',
    'Enter a verified primary email and choose one permission. Catalog includes Trash. Team administration and payouts stay with the owner.',
    'Confirm your password for each change. A new grant signs the recipient out. Revoking one permission leaves their other permissions in place.',
  ],
  operations: [
    'Use owner tools',
    'Choose a tool to manage stock, listings, campaigns or payouts. Orders show individual items. Audit lists recorded changes.',
    'Check the seller, amount and current status before submitting. Return to the same tool to verify the result.',
  ],
  security: [
    'Protect your account',
    'Set up an authenticator and store its single-use recovery codes somewhere private. Keep your primary email available for sign-in.',
    'Review the browsers under Active sessions. End sessions you do not recognize. Changing your password signs out your other devices.',
  ],
};
function deskGuide(owner) {
  const [title, meaning, instructions] =
    adminView === 'overview' && !owner
      ? [
          'Your access',
          'Only assigned workspaces appear here.',
          'Choose a workspace to see its queue. Ask the owner if you need a different permission.',
        ]
      : deskGuides[adminView];
  return `<details class="desk-guide"><summary>${deskIcon('guide')}${title}<span>How it works ${deskIcon('down')}</span></summary>
    <div><p><strong>What it means</strong>${meaning}</p><p><strong>How to use it</strong>${instructions}</p></div></details>`;
}
function deskContent(data, delegated) {
  if (data.report) return salesOverview(data.report);
  if (adminView === 'operations') return '<div id="owner-workspace"></div>';
  if (adminView === 'security') return securityDesk(state.user);
  const content = delegated || staffSections(data, adminView);
  if (adminView === 'team') return content;
  const queues = {
    vendors: ['Shop directory', data.vendors?.length],
    fulfillment: ['Order items', data.lines?.length],
    support: [
      'Open cases',
      data.tickets?.filter((t) => t.status === 'open').length +
        data.returns?.length +
        data.disputes?.filter((d) => d.status === 'open').length,
    ],
  };
  const queue = queues[adminView];
  return `<section class="panel desk-queue">${queue && content ? `<div class="pane-title"><h2>${queue[0]} <span>${queue[1]}</span></h2></div>` : ''}${content || deskEmpty(adminView)}</section>`;
}

async function navigateDesk(view) {
  if (!activeScope) return;
  adminView = view;
  tool('desk-confirm').close();
  finderDialog.close();
  const target = location.pathname;
  panel.inert = true;
  try {
    await renderTeam();
  } catch (error) {
    if (target === location.pathname) errorPanel(error);
  } finally {
    if (target === location.pathname) {
      panel.inert = false;
      window.scrollTo({ top: 0, behavior: 'instant' });
      $('h1', panel)?.focus({ preventScroll: true });
    }
  }
}
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[data-desk]');
  if (
    !link ||
    event.defaultPrevented ||
    event.button ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  if (location.pathname === link.pathname) {
    finderDialog.close();
    return;
  }
  history.pushState(null, '', link.pathname);
  navigateDesk(link.dataset.desk);
});
addEventListener('popstate', () => navigateDesk(location.pathname.split('/')[2] || 'overview'));

function confirmDesk(title, message, label, expires) {
  const dialog = tool('desk-confirm');
  if (dialog.open || !activeScope) return Promise.resolve(false);
  dialog.replaceChildren(
    fragment(`<div class="confirm-icon">${deskIcon('security')}</div>
    <h2 id="confirm-title">${html(title)}</h2><p id="confirm-message">${html(message)}</p>
    ${expires ? '<p class="lock-note">Reserved for your review for up to 90 seconds.</p>' : ''}
    <div><button type="button" class="outline-button" autofocus>Cancel</button>
    <button type="button" class="button">${html(label)}</button></div>`),
  );
  return new Promise((resolve) => {
    let confirmed = false;
    const timeout = expires
      ? setTimeout(
          () => {
            dialog.close();
            toast('Review time ended. Refresh before trying again.', true);
          },
          Math.max(0, expires - Date.now()),
        )
      : null;
    $('.outline-button', dialog).onclick = () => dialog.close();
    $('.button', dialog).onclick = () => {
      confirmed = true;
      dialog.close();
    };
    dialog.onclose = () => {
      clearTimeout(timeout);
      dialog.replaceChildren();
      resolve(confirmed);
    };
    dialog.showModal();
    $('.outline-button', dialog).focus();
  });
}
const rowEffects = {
  trash:
    'This will hide the listing and move it to Trash. Its stock, reviews and order history will stay intact.',
  restore:
    'This listing will return to the catalog as hidden. Publish it separately when you are ready.',
  ticket: 'The shopper will see your response and this ticket will close.',
  fulfillment: 'This advances shipment tracking for the shopper.',
  password: 'This will replace your password and end your other sessions.',
  dispute: 'This records your resolution and closes the dispute.',
};
async function saveDeskRow(form, editor, values, button) {
  const action = button?.dataset.action || editor;
  const label = button?.textContent.trim() || 'Confirm';
  const name = $('h3', form.closest('article') || form)?.textContent;
  const filter = $('[data-list-filter]')?.value;
  const details = {
    vendor:
      values.status === 'approved'
        ? 'Queued listings will become public.'
        : 'Published listings will be hidden until approval.',
    grant: `${values.revoke ? 'Remove' : 'Grant'} ${values.permission} access for ${values.email}. ${values.revoke ? 'Other permissions stay unchanged.' : 'They will need to sign in again.'}`,
    catalog:
      values.active === 'yes'
        ? 'Shoppers will be able to see this listing.'
        : 'This will remove the listing from the storefront until you republish it.',
    return:
      values.status === 'approved'
        ? 'Approve this return and issue a sandbox refund.'
        : 'Reject this return without a refund.',
  };
  const message = details[action] || rowEffects[action];
  const title =
    (action === 'grant' ? 'Change team access' : label) + (name ? ' · ' + name : '') + '?';
  const view = adminView;
  let lease;
  try {
    if (editor === 'catalog') {
      values.version = Number(values.version);
      values.active = values.active === 'yes';
      lease = await api('/team', { action: 'lock', id: values.id, version: values.version });
      if (!lease.leaseId)
        throw Error('Could not reserve the listing. Refresh before trying again.');
      values.token = lease.leaseId;
    }
    if (
      !form.isConnected ||
      !(await confirmDesk(
        title,
        message,
        action === 'grant' ? 'Confirm change' : label,
        lease?.expires,
      )) ||
      !form.isConnected
    )
      return;
    if (action === 'password') await api('/account/manage/password', values);
    else if (['grant', 'vendor', 'catalog', 'trash', 'restore'].includes(action))
      await api('/team', { ...values, action });
    else await api('/operations/' + action, values);
    lease = null;
    if (view === adminView && form.isConnected) {
      await renderTeam();
      const search = $('[data-list-filter]');
      if (search && filter) {
        search.value = filter;
        search.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    toast(
      action === 'trash'
        ? 'Listing moved to Trash.'
        : action === 'restore'
          ? 'Restored as hidden.'
          : 'Changes saved.',
    );
  } finally {
    for (const input of $$('input[type=password]', form)) input.value = '';
    if (lease)
      await api('/team', { action: 'unlock', id: values.id, token: lease.leaseId }).catch(() => {});
  }
}

function deskFormEffect(form) {
  const effects = {
    revoke:
      form.dataset.id === 'others'
        ? 'All sessions except this one will be signed out.'
        : 'The selected session will be signed out.',
    'mfa-disable': 'Future sign-ins will no longer require your authenticator.',
    stock: 'Adjust the available units at the chosen location. This creates a stock movement.',
    product: 'Save the entered price, product details and publication setting.',
    staff: 'Send an invitation to the selected shop with the chosen role.',
    'account-status': 'Change this account’s access to marketplace features.',
    'appeal-resolve': 'Record your decision and close this appeal.',
    'dispute-resolve': 'Record the outcome and close the dispute.',
    'payout-resolve': 'Record the payout decision against the seller’s sandbox balance.',
    campaign: 'Queue this message for eligible shoppers who opted in to promotions.',
    promotion: 'Create this coupon with the displayed limits and expiry.',
    'promotion-status': 'Change whether this code can be used at checkout.',
    transfer: 'Move units between the two selected stock locations.',
    tracking: 'Update the shipment information shown to the shopper.',
    scan: 'Record this scan against the selected inventory or order.',
    location: 'Add this location to the shop’s stock records.',
    media: 'Upload this file to quarantine for inspection.',
    'media-retry': 'Submit this file for inspection again.',
    preferences: 'Use the selected settings for this account.',
    ticket: 'Send this reply and close the ticket.',
  };
  return effects[form.dataset.form] || 'Save these changes to the current workspace.';
}

function securitySeal() {
  return `<svg class="security-seal" viewBox="0 0 180 154" aria-hidden="true">
    <defs>
      <linearGradient id="seal-rim" x1="0" x2=".7" y2="1">
        <stop stop-color="#fff"/><stop offset=".34" stop-color="#b8caff"/><stop offset=".53" stop-color="#aa90ff"/><stop offset=".84" stop-color="#6959d9"/><stop offset="1" stop-color="#e0e7ff"/>
      </linearGradient>
      <linearGradient id="seal-face" x1=".1" y1="0" x2=".85" y2="1">
        <stop stop-color="#8bf2ff"/><stop offset=".38" stop-color="#817aff"/><stop offset=".8" stop-color="#4e32d4"/><stop offset="1" stop-color="#342289"/>
      </linearGradient>
      <linearGradient id="seal-edge" x1="0" x2="0" y2="1">
        <stop stop-color="#9787ff"/><stop offset=".35" stop-color="#41329a"/><stop offset=".62" stop-color="#7060ff"/><stop offset="1" stop-color="#291581"/>
      </linearGradient>
    </defs>
    <g transform="rotate(-22 90 78)" stroke="#cbc6ff" fill="none" stroke-opacity=".28">
      <ellipse cx="90" cy="78" rx="88" ry="34"/><ellipse cx="90" cy="78" rx="82" ry="47"/>
      <circle cx="15" cy="59" r="3" fill="#9ceaff"/><circle cx="159" cy="107" r="2" fill="#d6cfff"/>
    </g>
    <g transform="rotate(9 90 74)">
      <path d="M81 14 95 12 143 29V64Q142 111 94 134L80 137Z" fill="url(#seal-edge)"/>
      <path d="M81 14Q105 27 130 32V66Q129 113 81 137Q33 116 32 66V32Q57 28 81 14Z" fill="url(#seal-rim)" stroke="#dfe5ff"/>
      <path d="M81 23Q101 35 122 39V66Q121 106 81 128Q41 108 40 66V39Q62 35 81 23Z" fill="url(#seal-face)" stroke="#c1c5ff" stroke-width="2"/>
      <path d="M81 24V126Q42 107 41 66V40Q63 35 81 24" fill="#fff" opacity=".14"/>
      <path d="M61 74 75 88 103 57" fill="none" stroke="#352aa1" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M60 70 74 84 102 53" fill="none" stroke="#f8faff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
  </svg>`;
}

function securityDesk(user) {
  const method = (icon, name, info, action, form) =>
    `<details class="method" data-method="${icon}"><summary class="setting-row">
      <span class="setting-icon">${deskIcon(icon)}</span>
      <span><strong>${name}</strong><small>${info}</small></span>
      <span class="setting-action"><span>${action}</span><span>Cancel</span></span>
    </summary><div class="method-form">${form}</div></details>`;
  return `<div class="security-grid">
    <section class="panel methods"><h2>Sign-in methods</h2>
      <div class="setting-row"><span class="setting-icon">${deskIcon('email')}</span>
        <span><strong>Primary email</strong><small>${html(user.email)}</small></span>
        ${deskStatus(user.emailVerified ? 'Verified' : 'Unverified', user.emailVerified)}
      </div>
      ${method(
        'lock',
        'Password',
        'At least 12 characters',
        'Change',
        editor(
          'password',
          credentials() +
            '<label>New password<input name="newPassword" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></label>',
          'Change password',
        ),
      )}
      ${method('phone', 'Authenticator app', user.mfa ? 'Enabled for sign-in' : 'Not set up', user.mfa ? 'Manage' : 'Set up', securityControls(user, true))}
    </section>
    <aside class="protection">
      ${securitySeal()}
      <div><small>Account protection</small>
      <h2>${user.mfa ? 'Authenticator enabled' : 'Add an authenticator'}</h2>
      <p>${user.mfa ? 'Keep your recovery codes somewhere safe in case you lose your phone.' : 'Use a code from your phone to protect sign-ins, even if someone learns your password.'}</p></div>
    </aside>
    <div id="account-extras" aria-busy="true">Loading sessions and preferences…</div>
  </div>`;
}

function deskStatus(label, active) {
  return `<span class="desk-status ${active ? 'positive' : ''}">${html(label)}</span>`;
}

function renderSecurityExtras(target, prefs, sessions) {
  const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const switches = [
    ['personalized', 'Recommendations', 'Tailor suggestions to your activity.'],
    ['campaigns', 'Promotional messages', 'Receive offers and product news.'],
    ['push', 'Device notifications', 'Allow device alerts where supported.'],
  ]
    .map(
      ([
        name,
        label,
        description,
      ]) => `<label class="setting-row"><span><strong>${label}</strong><small>${description}</small></span>
    <input type="checkbox" role="switch" name="${name}" ${prefs[name] ? 'checked' : ''}></label>`,
    )
    .join('');
  const devices = sessions
    .sort((a, b) => Number(b.current) - Number(a.current))
    .map(
      (s) =>
        `<article class="setting-row"><span class="setting-icon">${deskIcon('device')}</span>
      <div><h3>${html(s.device)}</h3><small>Signed in ${html(time.format(s.created_at))}</small></div>
      ${s.current ? deskStatus('This session', true) : ef('revoke', '', 'End session', `data-id="${html(s.id)}"`)}
    </article>`,
    )
    .join('');
  target.replaceChildren(
    fragment(`<section class="panel sessions">
    <div class="pane-title"><h2>Active sessions <span>${sessions.length}</span></h2>
      ${sessions.length > 1 ? ef('revoke', '', 'End other sessions', 'data-id="others"') : ''}</div>
      ${devices}
      <a class="account-download" href="/api/account/export" download="cartfletch-account.json">${deskIcon('download')}Export account data</a>
    </section>
    <section class="panel preferences"><h2>Preferences</h2>${ef('preferences', switches, 'Save preferences')}</section>`),
  );
  target.removeAttribute('aria-busy');
}

document.addEventListener(
  'toggle',
  (event) => {
    const method = event.target;
    if (!method.isConnected) return;
    if (method.matches?.('details.permission-row') && !method.open) {
      $('form', method).reset();
      $('.error', method).textContent = '';
    }
    if (!method.matches?.('details.method')) return;
    if (method.open) {
      for (const other of $$('.method[open]', panel)) if (other !== method) other.open = false;
      $('input', method)?.focus({ preventScroll: true });
    } else {
      const body = $('.method-form', method);
      if (method.dataset.method === 'phone')
        body.replaceChildren(fragment(securityControls(state.user, true)));
      else {
        $('form', body).reset();
        $('.error', body).textContent = '';
      }
    }
  },
  true,
);

function deskEmpty(view) {
  const [title, description] = {
    team: [
      'No delegated access yet',
      'Granted permissions will appear here. Open a permission to revoke it.',
    ],
    catalog: ['No listings yet', 'Products will appear here when shops create them.'],
    vendors: ['No shops yet', 'Review new shops here before their listings go live.'],
    trash: [
      'Trash is empty',
      'Listings you remove from the catalog will appear here for recovery.',
    ],
    support: [
      'All caught up',
      'New support tickets, return requests and disputes will appear here.',
    ],
    fulfillment: [
      'No items in progress',
      'Confirmed orders will appear here for packing, shipping and delivery.',
    ],
  }[view];
  return `<div class="desk-empty">
    <div class="empty-art" aria-hidden="true"><span>${deskIcon(view)}</span></div>
    <h3>${title}</h3><p>${description}</p>${view === 'trash' ? deskLink('catalog') : ''}
  </div>`;
}

function ownerToolPicker(tabs, extras) {
  const labels = {
    inventory: 'Inventory',
    orders: 'Fulfillment',
    product: 'Add product',
    staff: 'Team access',
    tickets: 'Support',
    returns: 'Returns',
    reviews: 'Moderation',
    audit: 'Audit',
    ...Object.fromEntries(extras),
  };
  const groups = {
    'Catalog & stock': ['inventory', 'product', 'locations', 'scans', 'media'],
    'Order management': ['orders', 'tracking', 'returns'],
    'Customer care': ['tickets', 'disputes', 'reviews'],
    Business: ['growth', 'payouts', 'reports'],
    Administration: ['staff', 'accounts', 'audit'],
  };
  const options = Object.entries(groups)
    .map(
      ([label, ids]) =>
        `<optgroup label="${label}">${ids
          .filter((id) => tabs.includes(id))
          .map(
            (id) =>
              `<option value="${id}" ${id === operationsTab ? 'selected' : ''}>${html(labels[id])}</option>`,
          )
          .join('')}</optgroup>`,
    )
    .join('');
  return `<label class="owner-toolbox">${deskIcon('operations')}<span>Switch tool</span>
    <select id="owner-tool">${options}</select></label>`;
}

function prepareOwnerTools(target, picker) {
  picker.onchange = () => showTab(picker.value);
  for (const table of $$('table', target)) {
    const headers = $$('thead th', table).map((th) => th.textContent);
    if (headers.length < 3 || !table.tBodies.length) continue;
    for (const row of table.tBodies[0].rows) {
      for (const cell of row.cells) cell.dataset.column = headers[cell.cellIndex];
    }
  }
}

function ownerAccountSummary(user) {
  return `<summary class="setting-row">
    <span><strong>${html(user.name)}</strong><small>${html(user.email)}</small></span>
    <span class="account-role">${deskStatus(user.restricted ? 'Restricted' : user.role, false)}${deskIcon('down')}</span>
  </summary>`;
}
