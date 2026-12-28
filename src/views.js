import { categories } from './catalog.js';
export const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const xml = escape;
const money = (cents) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
const safeJson = (value) =>
  JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  );
const icon = (name) =>
  `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${{ search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4"/>', heart: '<path d="M20.5 9c0 4.2-8.5 9-8.5 9S3.5 13.2 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2Z"/>', bag: '<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>', user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>', arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>', chevron: '<path d="m9 6 6 6-6 6"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', check: '<path d="m5 12 4 4L19 6"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>' }[name] || ''}</svg>`;
const logo = (assetVersion) =>
  `<a class="wordmark" href="/" aria-label="Cartfletch home"><img src="/logo.svg?v=${assetVersion('logo.svg')}" alt="" width="37" height="37"><span>Cartfletch</span></a>`;
const appearance = `<button id="appearance" type="button" aria-label="Dark mode" aria-pressed="false" title="Switch between light and dark">
  <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
    <defs><mask id="eclipse"><rect width="24" height="24" fill="white"/><circle class="shade" cx="25" cy="0" r="8" fill="black"/></mask></defs>
    <circle cx="12" cy="12" r="8.5" fill="currentColor" mask="url(#eclipse)"/>
    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"/>
  </svg></button>`;
const discover = `<nav class="browse" aria-label="Main navigation">
  <details id="explore"><summary aria-label="Discover"><span>Discover</span>${icon('chevron')}${icon('menu')}</summary>
  <div class="directory">${[
    ['Shop all','/shop','studio-01-1'],
    ['Offers','/offers','studio-06-2'],
    ['Saved','/saved','studio-13-3'],
    ['Technology','/shop?category=Technology','speaker'],
    ['Living','/shop?category=Living','chair'],
    ['Style','/shop?category=Style','shoes'],
    ['Everyday','/shop?category=Everyday','mug'],
    ['Orders','/orders','bag'],
    ['Account','/account','watch'],
  ].map(([name,url,image])=>`<a href="${url}"><img src="/images/${image}.jpg" width="50" height="50" alt="">${name}</a>`).join('')}</div></details>
  <a href="/shop">Shop all</a><a href="/offers">Offers</a></nav>`;
const footer = (assetVersion) => `
  <footer class="site-footer">
    <div class="section footer-top">
      <div>${logo(assetVersion)}<p>Independent shops.<br>One shopping bag.</p></div>
      <div><strong>Discover</strong>${categories.map((name) => `<a href="/shop?category=${name}">${name}</a>`).join('')}</div>
      <div><strong>Shopping</strong><a href="/saved">Saved items</a><a href="/orders">Orders</a><a href="/support">Support</a><a href="/account#seller">Become a seller</a></div>
    </div>
    <div class="section footer-bottom"><span>© ${new Date().getFullYear()} Cartfletch</span><span>Sandbox marketplace · USD</span>
      <a href="/offers">Current offers</a>
    </div>
  </footer><a class="to-top" href="#top" aria-label="Back to top" hidden><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23" pathLength="100"/></svg>${icon('arrow')}</a>`;
const bread = (items) =>
  `<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a>${items.map((item, i) => `<span aria-hidden="true">/</span>${i === items.length - 1 ? `<span aria-current="page">${escape(item.name)}</span>` : `<a href="${escape(item.url)}">${escape(item.name)}</a>`}`).join('')}</nav>`;
const card = (p) =>
  `<article class="product-card"><div class="product-picture"><a href="/product/${escape(p.id)}" aria-label="View ${escape(p.name)}"><img src="/images/${escape(p.image)}.jpg" alt="${escape(p.name)}" width="440" height="440" loading="lazy"></a><button class="save-icon icon-button" type="button" data-save="${escape(p.id)}" data-save-name="${escape(p.name)}" aria-label="Save ${escape(p.name)}" aria-pressed="false">${icon('heart')}</button>${p.stock === 0 ? '<span class="sold-label">Sold out</span>' : ''}</div><div class="card-meta"><div><p class="seller-name">${escape(p.seller)}</p><h3><a href="/product/${escape(p.id)}">${escape(p.name)}</a></h3><p class="price">${money(p.price)}</p><button type="button" class="compare-link" data-compare="${escape(p.id)}" aria-pressed="false">Compare</button></div><button class="quick-add" type="button" aria-label="Add ${escape(p.name)} to bag" data-add="${escape(p.id)}" ${p.stock === 0 ? 'disabled' : ''}>${icon('plus')}</button></div></article>`;
const grid = (items) =>
  items.length
    ? `<div class="product-grid">${items.map(card).join('')}</div>`
    : '<div class="empty"><h2>No matches yet.</h2><p>Try a different search or explore all products.</p><a class="button" href="/shop">Browse all products</a></div>';
const privateShell = (title, description, id) =>
  `<section class="section private-section">${bread([{ name: title }])}<div class="page-heading"><h1>${title}</h1><p>${description}</p></div><div id="${id}" class="dynamic-panel" aria-live="polite"><p class="loading">Loading…</p></div></section>`;
function spotlight(items) {
  const lamps = items.filter(p => p.seller === 'Fieldwork' && /^studio-01-[1-5]$/.test(p.image)
    && p.variant_group === 'halo-dome-lamp');
  if (!lamps.length) return '';
  const finish = p => escape(JSON.parse(p.attributes_json).Finish);
  const number = p => p.image.slice(-1);
  return `<section class="spotlight" id="studio" aria-labelledby="feature-title" data-finish="${number(lamps[0])}">
    <div class="exhibit">
      <h1 id="feature-title">Halo Dome</h1>
      <div class="object">
        ${lamps.map((p,i) => `<a class="lamp" href="/product/${escape(p.id)}" ${i ? 'hidden' : ''}>
          <img src="/images/halo-${number(p)}.webp" width="1120" height="1120" alt="${escape(p.name)}" fetchpriority="${i ? 'low' : 'high'}">
        </a>`).join('')}
      </div>
      <div class="feature-copy">
        <h2>Table lamp by Fieldwork</h2>
        <p>A spun dome, a slender brass stem and a pool of light for your bedside.</p>
        <a href="/shop" class="exhibit-link">Explore the collection ${icon('arrow')}</a>
      </div>
      <div class="finishes">
        <div class="tones" role="group" aria-label="Lamp finish">
          ${lamps.map((p,i) => `<button type="button" aria-pressed="${!i}" aria-label="${finish(p)}" data-tone="${number(p)}"></button>`).join('')}
        </div>
        <div aria-live="polite">
          ${lamps.map((p,i) => `<a class="finish-link" href="/product/${escape(p.id)}" ${i ? 'hidden' : ''}>${finish(p)} · ${money(p.price)} ${icon('arrow')}</a>`).join('')}
        </div>
      </div>
      <a href="#scene" class="advance" aria-label="Scroll to shop the scene">${icon('arrow')}</a>
    </div>
  </section>`;
}
const parcel = `<div class="glacier-3d" aria-hidden="true"><canvas id="glacier-canvas"></canvas></div>`;
const photoLinks = (items) => ['headphones', 'bag', 'lamp', 'mug'].map((image) => {
  const item = items.find((product) => product.image === image);
  if (!item) return '';
  return `<a class="pin pin-${image}" href="/product/${escape(item.id)}">
    ${icon('plus')}<span>${escape(item.name)} · ${money(item.price)}</span>
  </a>`;
}).join('');

export function renderPage({ store, url, nonce, canonical, assetVersion }) {
  const path = url.pathname;
  let title = 'Everyday, elevated.',
    description =
      'Discover thoughtful essentials from independent sellers. Shop technology, living, style and everyday objects on Cartfletch.',
    content = '',
    status = 200,
    privatePage = false,
    canonicalPath = path,
    breadcrumbs = [],
    schema = [];
  if (path === '/') {
    const items = store.catalog();
    const feature = spotlight(items);
    const titleTag = feature ? 'h2' : 'h1';
    content = `${feature}<section class="scene" id="scene" aria-labelledby="scene-title">
      <div class="scene-copy">
        <${titleTag} id="scene-title">Find your<br>kind of good.</${titleTag}>
        <p>Shop the scene. Choose a marker for details and pricing.</p>
        <a class="exhibit-link" href="${feature ? '#collection' : '/shop'}">${feature ? 'Fresh finds' : 'Explore the collection'} ${icon('arrow')}</a>
      </div>
      <div class="hero-visual">
        <img src="/images/hero.jpg" alt="Headphones, a backpack, a lamp and a mug on ice-blue plinths" width="1672" height="941" loading="lazy">
        ${photoLinks(items)}
      </div>
    </section><div class="benefit-bar section"><span class="dispatch">${parcel}Independent sellers</span><span>Free shipping on orders $100+</span><span>Sandbox checkout</span></div><section class="section catalog-section" id="collection"><div class="section-heading"><div><h2>Fresh finds<span class="brand-dot">.</span></h2></div><a class="text-link" href="/shop">View all products ${icon('arrow')}</a></div>${grid(items.slice(0, 8))}</section>`;
    schema.push(
      { '@type': 'WebSite', name: 'Cartfletch', url: canonical, description },
      {
        '@type': 'Organization',
        name: 'Cartfletch',
        url: canonical,
        logo: `${canonical}/logo.svg`,
      },
    );
  } else if (path === '/offers') {
    title = 'Current offers';
    description = 'Choose one code for your bag. Discounts apply to merchandise before tax.';
    const now = Date.now();
    const offers = store.all(
      `SELECT p.* FROM promotions p JOIN listed_promotions USING(code)
       WHERE active=1 AND starts<=? AND ends>?
       AND (SELECT count(*) FROM redemptions r WHERE r.code=p.code)<max_uses
       ORDER BY ends LIMIT 50`, now, now);
    content = `<section class="section private-section">${bread([{name:title}])}
      <div class="page-heading"><h1>Current offers.</h1><p>${description}</p></div>
      <div class="passes">${offers.map(p => `<article class="pass">
        <div><span>Cartfletch / Shopping pass</span><h2>${p.percent}% off</h2>
        <p>${p.minimum ? 'Spend at least '+money(p.minimum) : 'No minimum spend'} · ${p.per_owner} per shopper</p>
        <small>Ends ${new Date(p.ends).toUTCString()}</small></div>
        <div><strong>${escape(p.code)}</strong><a href="/cart?coupon=${encodeURIComponent(p.code)}" class="button">Apply to bag ${icon('arrow')}</a></div>
      </article>`).join('') || '<p>No public offers are available right now.</p>'}</div>
      <h2>Using your code</h2><p>Add an item first, then apply a pass or enter a private code in your bag. Check the discount before placing your order. Limited codes are claimed at checkout.</p>
      <a class="text-link" href="/shop">Explore the collection ${icon('arrow')}</a></section>`;
  } else if (path === '/shop') {
    const q = (url.searchParams.get('q') || '').slice(0, 120),
      category = categories.find((c) => c === url.searchParams.get('category')) || '',
      sort = ['price', 'expensive', 'name'].includes(url.searchParams.get('sort'))
        ? url.searchParams.get('sort')
        : '';
    const page = Math.min(
      9999,
      Math.max(1, Number.parseInt(url.searchParams.get('page'), 10) || 1),
    );
    const items = store.catalog({ q, category, sort, page, limit: 24 });
    const hasNext =
      items.length === 24 &&
      page < 9999 &&
      store.catalog({ q, category, sort, page: page + 1, limit: 24 }).length > 0;
    title = q ? `Search for ${q}` : category || 'Shop the collection';
    description = `Browse ${category || 'all'} products from independent sellers on Cartfletch.`;
    canonicalPath = category ? `/shop?category=${encodeURIComponent(category)}` : '/shop';
    if (page > 1) canonicalPath += (category ? '&' : '?') + 'page=' + page;
    privatePage = Boolean(q || sort || (page > 1 && !items.length));
    breadcrumbs = [
      { name: 'Shop', url: '/shop' },
      ...(category ? [{ name: category, url: canonicalPath }] : []),
    ];
    const filterUrl = (c, targetPage = 1) =>
      '/shop?' +
      new URLSearchParams({
        ...(q ? { q } : {}),
        ...(c ? { category: c } : {}),
        ...(sort ? { sort } : {}),
        ...(targetPage > 1 ? { page: String(targetPage) } : {}),
      }).toString();
    content = `<section class="section catalog-section shop-page">${bread(breadcrumbs)}<div class="page-heading"><h1>${escape(title)}<span class="brand-dot">.</span></h1><p>${escape(q ? 'Results for your search.' : 'Browse by department or search by seller and product code. Compare finishes, prices and availability before you choose.')}</p></div><form class="shop-filters" method="get" action="/shop"><label class="search-field">${icon('search')}<input type="search" name="q" placeholder="Search by name, brand or code" aria-label="Search products" value="${escape(q)}"></label>${category ? `<input type="hidden" name="category" value="${escape(category)}">` : ''}<label class="sort-label">Sort by <select name="sort"><option value="">Featured</option><option value="price" ${sort === 'price' ? 'selected' : ''}>Price: low to high</option><option value="expensive" ${sort === 'expensive' ? 'selected' : ''}>Price: high to low</option><option value="name" ${sort === 'name' ? 'selected' : ''}>Name A–Z</option></select></label><button class="button" type="submit">Apply</button></form><div class="shop-toolbar"><div class="category-tabs"><a class="${!category ? 'active' : ''}" href="${escape(filterUrl(''))}">All finds</a>${categories.map((c) => `<a class="${category === c ? 'active' : ''}" href="${escape(filterUrl(c))}">${c}</a>`).join('')}</div><span>${items.length} ${items.length === 1 ? 'item' : 'items'}</span></div>${grid(items)}${page > 1 || hasNext ? `<nav class="pagination" aria-label="Catalog pages">${page > 1 ? `<a class="outline-button" href="${escape(filterUrl(category, page - 1))}">Previous page</a>` : ''}<span>Page ${page}</span>${hasNext ? `<a class="outline-button" href="${escape(filterUrl(category, page + 1))}">Next page ${icon('arrow')}</a>` : ''}</nav>` : ''}</section>`;
    schema.push({
      '@type': 'CollectionPage',
      name: title,
      url: canonical + canonicalPath,
      description,
    });
  } else if (path.startsWith('/product/')) {
    const p = store.product(path.slice(9));
    if (p) {
      title = p.name;
      description = p.description;
      breadcrumbs = [
        { name: 'Shop', url: '/shop' },
        { name: p.category, url: '/shop?category=' + p.category },
        { name: p.name, url: path },
      ];
      const reviews = store.all(
        'SELECT r.rating,r.body,u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE product=? AND published=1',
        p.id,
      );
      schema.push({
        '@type': 'Product',
        name: p.name,
        description: p.description,
        image: `${canonical}/images/${p.image}.jpg`,
        sku: p.short_code,
        brand: { '@type': 'Brand', name: p.seller },
        offers: {
          '@type': 'Offer',
          url: canonical + path,
          priceCurrency: 'USD',
          price: (p.price / 100).toFixed(2),
          availability: `https://schema.org/${p.stock ? 'InStock' : 'OutOfStock'}`,
        },
        ...(reviews.length
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: reviews.reduce((n, r) => n + r.rating, 0) / reviews.length,
                reviewCount: reviews.length,
              },
            }
          : {}),
      });
      content = `<section class="section detail">${bread(breadcrumbs)}<div class="detail-grid"><div class="detail-picture"><img src="/images/${escape(p.image)}.jpg" alt="${escape(p.name)}" width="880" height="880" fetchpriority="high"></div><div class="detail-copy"><p class="eyebrow">${escape(p.seller)} / ${escape(p.category)}</p><h1>${escape(p.name)}<span class="brand-dot">.</span></h1><div class="detail-price">${money(p.price)}</div><p class="detail-description">${escape(p.description)}</p><div class="availability"><span class="${p.stock ? 'accent-dot' : 'out-dot'}"></span>${p.stock ? `${p.stock} available` : 'Sold out'}</div><p data-viewing="${escape(p.id)}" hidden></p><div class="detail-actions"><button class="button" data-add="${escape(p.id)}" ${p.stock ? '' : 'disabled'}>Add to bag ${icon('bag')}</button><button class="outline-button" data-save="${escape(p.id)}" aria-pressed="false">${icon('heart')}<span data-save-label>Save</span></button></div><button class="compare-link" data-compare="${escape(p.id)}" aria-pressed="false">Compare product</button>${
        p.variant_group
          ? `<div class="variant-list"><strong>Choose a variant</strong>${store
              .all(
                'SELECT id,name,attributes_json FROM products WHERE seller=? AND variant_group=? AND active=1 ORDER BY name',
                p.seller,
                p.variant_group,
              )
              .map(
                (v) =>
                  `<a class="outline-button" href="/product/${escape(v.id)}" ${v.id === p.id ? 'aria-current="page"' : ''}>${escape(Object.values(JSON.parse(v.attributes_json)).join(' / ') || v.name)}</a>`,
              )
              .join('')}</div>`
          : ''
      }<dl class="details-list">${Object.entries(JSON.parse(p.attributes_json || '{}'))
        .map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`)
        .join(
          '',
        )}<div><dt>Seller</dt><dd>${escape(p.seller)}</dd></div><div><dt>Product code</dt><dd>${escape(p.short_code)}</dd></div><div><dt>Shipping</dt><dd>Free on orders $100+</dd></div></dl></div></div></section><section class="section review-section"><div class="section-heading"><h2>Customer reviews.</h2><span>${reviews.length} verified ${reviews.length === 1 ? 'review' : 'reviews'}</span></div>${reviews.length ? reviews.map((r) => `<article class="review"><p aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</p><strong>${escape(r.name)}</strong><p>${escape(r.body)}</p></article>`).join('') : '<p class="muted">No verified reviews yet.</p>'}</section><section class="section catalog-section"><div class="section-heading"><h2>More to discover.</h2><a class="text-link" href="/shop?category=${p.category}">Explore ${p.category} ${icon('arrow')}</a></div>${grid(
        store
          .catalog({ category: p.category })
          .filter((x) => x.id !== p.id)
          .slice(0, 4),
      )}</section>`;
    } else status = 404;
  } else {
    const pages = {
      '/cart': ['Your bag.', 'Adjust quantities or apply a code. Shipping is free from $100 before discounts.', 'cart-panel'],
      '/checkout': ['Checkout.', 'Check your address, discount and final total. Sandbox payments use simulated funds.', 'checkout-panel'],
      '/compare': ['Compare products.', 'Check prices and availability side by side. Choose Compare on a product to add it here.', 'compare-panel'],
      '/notifications': [
        'Notifications.',
        'Check order updates and shop announcements. Manage marketing preferences in your account.',
        'notifications-panel',
      ],
      '/saved': ['Saved finds.', 'Select the heart on any product to keep a shortlist. Open a saved item to check its current stock and finishes.', 'saved-panel'],
      '/account': ['Your account.', 'Manage your profile, sign-in sessions and shopping preferences. You can also apply to open a shop.', 'account-panel'],
      '/orders': ['Your orders.', 'Open an order to check shipment progress, review individual items or request a return.', 'orders-panel'],
      '/operations': [
        'Shop operations.',
        'Manage catalog, inventory and fulfillment.',
        'operations-panel',
      ],
      '/support': [
        'How can we help?',
        'Contact support and keep track of your requests.',
        'support-panel',
      ],
    };
    if (pages[path]) {
      privatePage = true;
      [title, description] = pages[path];
      content = privateShell(...pages[path]);
    } else if (/^\/orders\/[a-f0-9-]{36}$/.test(path)) {
      privatePage = true;
      title = 'Order details';
      description = 'Track the status of your purchase.';
      content = privateShell(title, description, 'order-panel');
    } else status = 404;
  }
  if (status === 404) {
    title = 'Page not found';
    description = 'This page could not be found.';
    privatePage = true;
    content = `<section class="section recovery">
      <div class="hero-frame">
        <div class="lost-parcel" aria-hidden="true">4<div><img src="/logo.svg" alt="">${parcel}</div>4</div>
        <div>
          <p class="eyebrow">404 / Page not found</p>
          <h1>This one’s gone missing.</h1>
          <p>The link may be outdated or the item may have moved. Search the collection or pick a department below.</p>
          <form action="/shop" role="search">
            <input name="q" type="search" placeholder="Try headphones" aria-label="Search the collection">
            <button class="button">Search</button>
          </form>
          <nav aria-label="Browse departments"><a href="/shop">Shop all</a>${categories.map(cat => `<a href="/shop?category=${cat}">${escape(cat)}</a>`).join('')}</nav>
          <a class="text-link" href="/support">Get help with an order ${icon('arrow')}</a>
        </div>
      </div>
    </section>`;
  }
  if (breadcrumbs.length && !privatePage)
    schema.push({
      '@type': 'BreadcrumbList',
      itemListElement: [{ name: 'Home', url: '/' }, ...breadcrumbs].map((b, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: b.name,
        item: canonical + b.url,
      })),
    });
  const heading = `${title} | Cartfletch`;
  const socialImage =
    path.startsWith('/product/') && status === 200
      ? `${canonical}/images/${store.product(path.slice(9)).image}.jpg`
      : `${canonical}/images/hero.jpg`;
  const html = `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><script nonce="${nonce}">try{if(localStorage.getItem('cartfletch-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}</script><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f5f9fc"><title>${escape(heading)}</title><meta name="description" content="${escape(description)}"><meta name="robots" content="${privatePage ? 'noindex, nofollow' : 'index, follow'}"><link rel="canonical" href="${escape(canonical + canonicalPath)}"><meta property="og:type" content="${path.startsWith('/product/') && status === 200 ? 'product' : 'website'}"><meta property="og:site_name" content="Cartfletch"><meta property="og:title" content="${escape(heading)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${escape(canonical + canonicalPath)}"><meta property="og:image" content="${escape(socialImage)}"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.ico?v=${assetVersion('favicon.ico')}" type="image/x-icon" sizes="16x16 32x32 48x48"><link rel="icon" href="/favicon.svg?v=${assetVersion('favicon.svg')}" type="image/svg+xml" sizes="any"><link rel="apple-touch-icon" href="/images/apple-touch-icon.png?v=${assetVersion('images/apple-touch-icon.png')}" sizes="180x180"><link rel="stylesheet" href="/style.css?v=${assetVersion('style.css')}"><script nonce="${nonce}" src="/vendor/purify.min.js" defer></script><script nonce="${nonce}" src="/app.js?v=${assetVersion('app.js')}" defer></script>${path === '/' || status === 404 ? `<script nonce="${nonce}" type="module" src="/glacier.js?v=${assetVersion('glacier.js')}"></script>` : ''}${schema.length ? `<script nonce="${nonce}" type="application/ld+json">${safeJson({ '@context': 'https://schema.org', '@graph': schema })}</script>` : ''}</head><body id="top" tabindex="-1"><a class="skip" href="#main">Skip to content</a><header class="site-header"><div class="header-row section">${logo(assetVersion)}${discover}<div class="header-actions">${appearance}<form class="header-search" method="get" action="/shop"><label>${icon('search')}<input name="q" type="search" placeholder="Search products" aria-label="Search products"></label></form><a class="icon-button mobile-search" href="/shop" aria-label="Search">${icon('search')}</a><a href="/saved" class="icon-button" aria-label="Saved products">${icon('heart')}</a><a href="/account" class="icon-button account-link" aria-label="Account">${icon('user')}</a><a href="/cart" class="bag-link" aria-label="Shopping bag">${icon('bag')}<span id="bag-count">0</span></a></div></div></header><main id="main">${content}</main>${footer(assetVersion)}<div id="toast" role="status" aria-live="polite"></div></body></html>`;
  return { status, html };
}
