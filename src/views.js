import { guides as helpPages, guidePage, careHeader } from './guides.js';
﻿import { categories } from './catalog.js';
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
const guides = [
  ['All collections', '/collections', 'studio-03-4'],
  ['Lighting', '/shop?q=lamp', 'studio-02-2'],
  ['Objects in clay', '/shop?q=clay', 'studio-06-2'],
  ['Everyday audio', '/shop?q=speaker', 'studio-21-3'],
  ['Coffee corner', '/shop?q=mug', 'studio-13-5'],
  ['The wardrobe', '/shop?category=Style', 'studio-34-6'],
];
const serviceLinks = [
  ['Track order', '/tracking'],
  ['Returns', '/returns'],
  ['Warranty', '/warranty'],
  ['FAQ', '/faq'],
  ['Contact support', '/support'],
  ['Order history', '/orders'],
];
const shopLinks = [
  ['All products', '/shop'],
  ['Living', '/shop?category=Living'],
  ['Technology', '/shop?category=Technology'],
  ['Style', '/shop?category=Style'],
  ['Everyday', '/shop?category=Everyday'],
  ['Offers', '/offers'],
  ['Saved', '/saved'],
  ['Compare', '/compare'],
  ['Account', '/account'],
];
const highlights = {
  explore: ['Shop by department', 'Studio lighting', '/shop?q=lamp', 'studio-02-2'],
  edits: ['Curated collections', 'Objects in clay', '/shop?q=clay', 'studio-06-2'],
  'help-menu': ['Customer care', 'Track an order', '/tracking', 'studio-22-4'],
};
const menu = (id, title, items) => {
  const [heading, caption, url, image] = highlights[id];
  return `<details id="${id}"><summary aria-label="${title}"><span>${title}</span>${icon('chevron')}${icon('menu')}</summary>
    <div class="directory">
      <p>${heading}</p>
      ${items.map(([label, href]) => `<a href="${href}">${label}${icon('chevron')}</a>`).join('')}
      <aside><a href="${url}"><img loading="lazy" src="/images/${image}.jpg" alt="" width="200" height="160"><span>${caption}${icon('arrow')}</span></a></aside>
      ${id === 'explore' ? '<div class="mobile-guides"><a href="/collections">Collections</a><a href="/faq">Help & FAQ</a><a href="/tracking">Track order</a><a href="/returns">Returns</a><a href="/support">Support</a><a href="/orders">Orders</a></div>' : ''}
    </div></details>`;
};
const discover = (query) => `<nav class="browse" aria-label="Main navigation">${menu('explore', 'Shop', shopLinks)}${menu('edits', 'Collections', guides)}${menu('help-menu', 'Help', serviceLinks)}</nav>
<form class="finder" method="get" action="/shop" role="search">
  ${icon('search')}<input name="q" value="${escape(query)}" role="combobox" aria-label="Search catalog" placeholder="Search products, shops or codes" autocomplete="off" maxlength="120" aria-autocomplete="list" aria-controls="matches" aria-expanded="false">
  <button type="button" data-clear-search aria-label="Clear search" ${query ? '' : 'hidden'}>×</button><button type="submit" aria-label="Submit search">${icon('arrow')}</button>
  <div id="matches" role="listbox" aria-label="Search results" hidden></div><span id="search-note" role="status"></span>
</form>`;
const columns = [
  ['Shop',[['All products','/shop'],['Collections','/collections'],['Offers','/offers'],['Compare','/compare']]],
  ['Customer care',[serviceLinks[0],serviceLinks[1],serviceLinks[3],serviceLinks[4]]],
  ['Account',[['Profile','/account'],['Orders','/orders'],['Wishlist','/saved'],['Coupon wallet','/account#wallet']]],
  ['Marketplace',[['Become a seller','/account#seller'],['Vendor portal','/vendor'],['Seller support','/support'],['Seller guidelines','/terms#sellers']]],
  ['Legal',[['Terms','/terms'],['Privacy','/privacy'],['Warranty','/warranty'],['Data controls','/account#privacy']]]
];
const footer = () => `
  <footer class="site-footer">
    <div class="section end-mark"><a href="/" aria-label="Cartfletch home"><img src="/logo.svg" width="40" height="40" alt="">Cartfletch</a>
      <a href="/tracking">Follow a delivery ${icon('arrow')}</a></div>
    <div class="section foot-grid">${columns.map(([name,links])=>`<details open><summary>${name}</summary>${links.map(([label,url])=>`<a href="${url}">${label}</a>`).join('')}</details>`).join('')}</div>
    <div class="section footer-bottom"><span>© ${new Date().getFullYear()} Cartfletch</span><span>Sandbox marketplace · USD</span><span>Free shipping on orders $100+</span></div>
  </footer><a class="to-top" href="#top" aria-label="Back to top" hidden><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="23" pathLength="100"/></svg>${icon('arrow')}</a>`;
const bread = (items) =>
  `<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/">Home</a>${items.map((item, i) => `<span aria-hidden="true">/</span>${i === items.length - 1 ? `<span aria-current="page">${escape(item.name)}</span>` : `<a href="${escape(item.url)}">${escape(item.name)}</a>`}`).join('')}</nav>`;
function swatches(p) {
  const seen = new Set();
  const options = [];
  for(const v of p.options || []) {
    const {Finish, Size}=JSON.parse(v.attributes_json);
    if(!Finish || seen.has(Finish) || Size!==JSON.parse(p.attributes_json).Size) continue;
    seen.add(Finish);
    const n=/^studio-\d\d-([1-7])$/.exec(v.image)?.[1];
    if(n) options.push(`<button type="button" data-swatch="${n}" aria-label="Preview ${escape(Finish)} for ${escape(p.name)}" aria-pressed="${v.id===p.id}" data-option="${escape(JSON.stringify({id:v.id,name:v.name,image:v.image,stock:v.stock,price:v.price}))}"></button>`);
  }
  return `<div class="chips">${options.join('')}</div>`;
}
const card = (p) => `<article class="product-card">
  <div class="product-picture"><a href="/product/${escape(p.id)}" aria-label="View ${escape(p.name)}"><img src="/images/${escape(p.image)}.jpg" alt="${escape(p.name)}" width="440" height="440" loading="lazy"></a>
  <button class="save-icon icon-button" type="button" data-save="${escape(p.id)}" data-save-name="${escape(p.name)}" aria-label="Save ${escape(p.name)}" aria-pressed="false">${icon('heart')}</button><span class="sold-label" ${p.stock?'hidden':''}>Sold out</span></div>
  <div class="card-meta"><p class="seller-name">${escape(p.seller)}</p>
    <h3><a href="/product/${escape(p.id)}">${escape(p.name)}</a></h3>
    ${swatches(p)}
    <p class="price">${money(p.price)}</p>
    <button type="button" class="compare-link" data-compare="${escape(p.id)}" aria-pressed="false">Compare</button>
    <button class="quick-add" type="button" aria-label="Add ${escape(p.name)} to bag" data-add="${escape(p.id)}" ${p.stock?'':'disabled'}>${icon('plus')}</button>
  </div></article>`;
const grid = (items) =>
  items.length
    ? `<div class="product-grid">${items.map(card).join('')}</div>`
    : '<div class="empty"><h2>No matches yet.</h2><p>Try a different search or explore all products.</p><a class="button" href="/shop">Browse all products</a></div>';
const privateShell = (title, description, id) => {
  const care = ['returns-panel', 'tracking-panel', 'support-panel'].includes(id);
  const heading = care
    ? careHeader('/' + id.split('-')[0], title.replace(/\.$/, ''), description)
    : `${bread([{ name: title }])}<div class="page-heading"><h1>${title}</h1><p>${description}</p></div>`;
  return `<section class="section ${care ? 'care' : 'private-section'}">${heading}
    <div id="${id}" class="dynamic-panel" aria-live="polite"><p class="loading">Loading…</p></div></section>`;
};
const productCare = `<nav class="purchase-care" aria-label="After your purchase">
  <a href="/returns"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h12a6 6 0 1 1 0 12H9M8 3 3 8l5 5"/></svg>
    <span><strong>Returns</strong>Request a return after delivery</span></a>
  <a href="/warranty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 9 3v6q0 7-9 11-9-4-9-11V5zM8 12l3 3 5-6"/></svg>
    <span><strong>Warranty</strong>Get help with a fault or damage</span></a>
</nav>`;

function variants(store, p) {
  if (!p.variant_group) return '';
  const items = store
    .all(
      'SELECT id,name,stock,image,attributes_json FROM products WHERE seller=? AND variant_group=? AND active=1 ORDER BY rowid',
      p.seller,
      p.variant_group,
    )
    .map((v) => ({ ...v, attributes: JSON.parse(v.attributes_json) }));
  const current = JSON.parse(p.attributes_json);
  const series = items.every((v) => v.attributes.Finish || v.attributes.Size);
  const keys = series ? ['Finish', 'Size'].filter((k) => current[k]) : ['Variant'];
  return `<div class="variant-list"><strong>Choose a variant</strong>${keys
    .map((key) => {
      const choices = items.filter((v) =>
        keys.every((k) => k === key || v.attributes[k] === current[k]),
      );
      return `<div><p>${key}</p>${choices.map((v) => `<a class="outline-button" data-variant="${key}" title="${escape(v.attributes[key] || v.name)}${v.stock ? '' : ' · sold out'}" ${key === 'Finish' && /^studio-\d\d-[1-7]$/.test(v.image) ? 'data-swatch-tone="' + v.image.slice(-1) + '"' : ''} href="/product/${escape(v.id)}" ${v.id === p.id ? 'aria-current="page"' : ''}>${escape(v.attributes[key] || v.name)}${v.stock ? '' : ' · sold out'}</a>`).join('')}</div>`;
    })
    .join('')}</div>`;
}
function spotlight(items) {
  const lamps = items.filter(p => p.seller === 'Fieldwork' && /^studio-01-[1-7]$/.test(p.image)
    && p.variant_group === 'halo-dome-lamp');
  if (!lamps.length) return '';
  const finish = p => escape(JSON.parse(p.attributes_json).Finish);
  const number = p => p.image.slice(-1);
  return `<section class="spotlight" id="studio" aria-labelledby="feature-title" data-finish="${number(lamps[0])}">
    <div class="exhibit">
      <div class="feature-copy">
        <p class="maker-line"><span>Fieldwork</span> Table lighting</p>
        <h1 id="feature-title">Halo <em>Dome</em></h1>
        <p class="feature-note">A spun shade on a slender brass stem. A soft pool of light for the last chapter of the night.</p>
      </div>
      <div class="plinth" aria-hidden="true"></div>
      <div class="object" data-model="studio-01">
        ${lamps.map((p,i) => `<a class="lamp" href="/product/${escape(p.id)}" ${i ? 'hidden' : ''}>
          <img src="/images/halo-${number(p)}.webp" width="1120" height="1120" alt="${escape(p.name)}" fetchpriority="${i ? 'low' : 'high'}">
        </a>`).join('')}
      </div>
      <div class="finishes">
        <div class="tones" role="group" aria-label="Lamp finish">
          ${lamps.map((p,i) => `<button type="button" aria-pressed="${!i}" aria-label="${finish(p)}" data-tone="${number(p)}"></button>`).join('')}
        </div>
        <div aria-live="polite">
          ${lamps.map((p,i) => `<a class="finish-link" href="/product/${escape(p.id)}" ${i ? 'hidden' : ''}>View in ${finish(p)} <span>${money(p.price)}</span></a>`).join('')}
        </div>
        <a href="/shop" class="all-designs">Explore the collection</a>
      </div>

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

export function renderPage({ store, url, nonce, canonical, assetVersion, adminAccess = () => 401 }) {
  const path = url.pathname;
  let title = 'Everyday, elevated.',
    description =
      'Discover thoughtful essentials from independent sellers. Shop technology, living, style and everyday objects on Cartfletch.',
    content = '',
    status = 200,
    isAdmin = false, privatePage = false,
    canonicalPath = path,
    breadcrumbs = [],
    schema = [];
  if (path === '/') {
    const items = store.catalog();
    const feature = spotlight(store.all("SELECT * FROM products WHERE active=1 AND variant_group='halo-dome-lamp' ORDER BY image"));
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
    </section><nav class="benefit-bar section" aria-label="Discover Cartfletch"><a class="dispatch" href="/collections">${parcel}Shop collections ${icon('arrow')}</a><a href="/offers">Current offers ${icon('arrow')}</a><a href="/faq">Shopping guide ${icon('arrow')}</a></nav><section class="section catalog-section" id="collection"><div class="section-heading"><div><h2>Fresh finds<span class="brand-dot">.</span></h2></div><a class="text-link" href="/shop">View all products ${icon('arrow')}</a></div>${grid(store.catalog({grouped:true,limit:16}).filter((p,i)=>i%2===0))}</section>`;
    schema.push(
      { '@type': 'WebSite', name: 'Cartfletch', url: canonical, description },
      {
        '@type': 'Organization',
        name: 'Cartfletch',
        url: canonical,
        logo: `${canonical}/logo.svg`,
      },
    );
  } else if (helpPages[path]) {
    [title,description]=helpPages[path];
    content=guidePage(path, escape);
  } else if(path==='/collections'){
    title='Collections';
    description='Explore lighting, objects, sound and clothing from independent shops.';
    content=`<section class="section private-section">${bread([{name:title}])}<div class="page-heading"><h1>Collections.</h1><p>${description}</p></div>
      <div class="editions">${guides.slice(1).map(([label,url,image],i)=>`<a href="${url}">
      <img src="/images/${image}.jpg" width="680" height="680" alt="" ${i>1?'loading="lazy"':''}>
      <div><span>0${i+1}</span><h2>${label}</h2>${icon('arrow')}</div>
      <p>${['From a focused desk light to a softer bedside glow.','Warm terracotta finishes for shelves, tables and everyday objects.','Speakers for a workbench, a bookshelf or a quiet corner.','Cups and mugs for a slow start or a quick espresso.','Layers and accessories for days on the move.'][i]}</p></a>`).join('')}</div></section>`;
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
        <div><strong>${escape(p.code)}</strong><a href="/cart?coupon=${encodeURIComponent(p.code)}" class="button">Apply to bag ${icon('arrow')}</a><button type="button" class="text-link" data-wallet="${escape(p.code)}">Save to wallet</button></div>
      </article>`).join('') || '<p>No public offers are available right now.</p>'}</div>
      <div class="pass-help"><h2>Using your code</h2><p>Add an item first, then apply a pass or enter a private code in your bag. Check the discount before placing your order. Limited codes are claimed at checkout.</p>
      <a class="text-link" href="/shop">Explore the collection ${icon('arrow')}</a></div></section>`;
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
    const limit = 24;
    const results = store.catalog({ grouped: true, q, category, sort, page, limit }, { lookAhead: true });
    const hasNext = results.length > limit && page < 9999;
    const items = results.slice(0, limit);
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
    content = `<section class="section catalog-section shop-page">${bread(breadcrumbs)}<div class="page-heading"><h1>${escape(title)}<span class="brand-dot">.</span></h1><p>${escape(q ? 'Results for your search.' : 'Choose a finish, save a favorite or compare up to three designs side by side.')}</p></div><div class="shop-toolbar"><div class="category-tabs"><a class="${!category ? 'active' : ''}" href="${escape(filterUrl(''))}">All finds</a>${categories.map((c) => `<a class="${category === c ? 'active' : ''}" href="${escape(filterUrl(c))}">${c}</a>`).join('')}</div><form class="shop-filters" method="get" action="/shop">${q ? `<input type="hidden" name="q" value="${escape(q)}">` : ''}${category ? `<input type="hidden" name="category" value="${escape(category)}">` : ''}<label class="sort-label">Sort by <select name="sort"><option value="">Featured</option><option value="price" ${sort === 'price' ? 'selected' : ''}>Price: low to high</option><option value="expensive" ${sort === 'expensive' ? 'selected' : ''}>Price: high to low</option><option value="name" ${sort === 'name' ? 'selected' : ''}>Name A–Z</option></select></label><button class="button" type="submit">Apply</button></form></div>${grid(items)}${page > 1 || hasNext ? `<nav class="pagination" aria-label="Catalog pages">${page > 1 ? `<a class="outline-button" href="${escape(filterUrl(category, page - 1))}">Previous page</a>` : ''}<span>Page ${page}</span>${hasNext ? `<a class="outline-button" href="${escape(filterUrl(category, page + 1))}">Next page ${icon('arrow')}</a>` : ''}</nav>` : ''}</section>`;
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
        'SELECT r.rating,r.body,r.is_demo,u.name FROM reviews r JOIN users u ON u.id=r.user_id WHERE product=? AND published=1 ORDER BY r.is_demo,r.created DESC,r.rowid DESC',
        p.id,
      );
      const realReviews = reviews.filter(r=>!r.is_demo);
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
        ...(realReviews.length
          ? {
              aggregateRating: {
                '@type': 'AggregateRating',
                ratingValue: realReviews.reduce((n, r) => n + r.rating, 0) / realReviews.length,
                reviewCount: realReviews.length,
              },
            }
          : {}),
      });
      content = `<section class="section detail">${bread(breadcrumbs)}<div class="detail-grid"><div class="detail-picture"${/^studio-\d\d-[1-7]$/.test(p.image)?` data-model="${p.image.slice(0,-2)}" data-finish="${p.image.slice(-1)}"><button hidden type="button" data-load>View in 3D</button><button hidden type="button" data-turn>Rotate 45°</button>`:'>'}<img src="/images/${escape(p.image)}.jpg" alt="${escape(p.name)}" width="880" height="880" fetchpriority="high"></div><div class="detail-copy"><p class="eyebrow">${escape(p.seller)} / ${escape(p.category)}</p><h1>${escape(p.name.split(' · ')[0])}<span class="brand-dot">.</span>${p.name.includes(' · ')?`<small>${escape(p.name.split(' · ').slice(1).join(' · '))}</small>`:''}</h1><div class="detail-price" aria-live="polite">${money(p.price)}</div>${variants(store,p)}<p class="detail-description">${escape(p.description)}</p><div class="stock-line"><div class="availability"><span class="${p.stock ? 'accent-dot' : 'out-dot'}"></span>${p.stock ? `${p.stock} available` : 'Sold out'}</div><p data-viewing="${escape(p.id)}" hidden></p></div><div class="detail-actions"><button class="button" data-add="${escape(p.id)}" disabled ${p.stock ? 'data-in-stock' : ''}>Add to bag ${icon('bag')}</button><button class="outline-button" data-save="${escape(p.id)}" aria-pressed="false">${icon('heart')}<span data-save-label>Save</span></button></div><button class="compare-link" data-compare="${escape(p.id)}" aria-pressed="false">Compare product</button><details class="product-facts"><summary>Product details &amp; shipping</summary><dl class="details-list">${Object.entries(JSON.parse(p.attributes_json || '{}'))
        .map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`)
        .join(
          '',
        )}<div><dt>Seller</dt><dd>${escape(p.seller)}</dd></div><div><dt>Product code</dt><dd>${escape(p.short_code)}</dd></div><div><dt>Shipping</dt><dd>Free on orders $100+</dd></div></dl></details>${productCare}</div></div></section><section class="section review-section"><div class="section-heading"><h2>Customer reviews.</h2><span>${reviews.length} ${reviews.length===realReviews.length?'verified ':''}${reviews.length === 1 ? 'review' : 'reviews'}</span></div>${reviews.length ? reviews.map((r) => `<article class="review"><p aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</p><strong>${escape(r.name)}</strong> <small class="review-source">${r.is_demo?'Sample review · Sandbox purchase':'Verified purchase'}</small><p>${escape(r.body)}</p></article>`).join('') : '<p class="muted">No verified reviews yet.</p>'}</section><section class="section catalog-section"><div class="section-heading"><h2>More to discover.</h2><a class="text-link" href="/shop?category=${p.category}">Explore ${p.category} ${icon('arrow')}</a></div>${grid(
        store
          .catalog({ grouped:true, category: p.category })
          .filter((x) => x.id !== p.id && (!p.variant_group || x.variant_group!==p.variant_group))
          .slice(0, 4),
      )}</section>`;
    } else status = 404;
  } else {
    const pages = {
      '/tracking':['Track an order.', 'Follow simulated shipments by seller. Each parcel has its own timeline.', 'tracking-panel'],
      '/returns':['Returns.', 'Send back all or part of a delivered order. Returns and refunds are simulated.', 'returns-panel'],
      '/vendor':['Vendor studio.', 'Manage your listings, stock and shipments from one workspace.', 'operations-panel'],
      ...Object.fromEntries(['','/team','/vendors','/support','/catalog','/fulfillment','/trash','/security','/operations'].map(section=>['/admin'+section,
        [section?section[1].toUpperCase()+section.slice(2)+' management':'Administration','Marketplace operations · Access depends on your assigned permissions.', 'team-panel']])),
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
      if (pages[path][2] === 'team-panel') status = adminAccess(path.split('/')[2]);
      isAdmin = pages[path][2] === 'team-panel' && status === 200;
      if (status === 200) content = isAdmin ? '' : privateShell(...pages[path]);
      else {
        const guest = status === 401;
        title = guest ? 'Staff sign-in' : 'Access restricted';
        description = guest ? 'Use your staff account and email verification code to continue.'
          : 'Your account does not have permission to open this workspace.';
        content = `<section class="section private-section"><div class="staff-entry"><div class="page-heading">
          <h1>${title}</h1><p>${description}</p></div>
          <a class="button" href="/account${guest ? '?next=' + encodeURIComponent(path) : ''}">${guest ? 'Sign in for staff access' : 'Back to account'}</a></div></section>`;
      }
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
          <h1>This one’s gone <em>missing.</em></h1>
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
  const storefront = () => `<header class="site-header"><div class="header-row section">${logo(assetVersion)}${discover(path === '/shop' ? (url.searchParams.get('q') || '').slice(0, 120) : '')}<div class="header-actions">${appearance}<a href="/saved" class="icon-button" aria-label="Saved products">${icon('heart')}</a><a href="/account" class="icon-button account-link" aria-label="Account">${icon('user')}</a><a href="/cart" class="bag-link" aria-label="Shopping bag">${icon('bag')}<span id="bag-count">0</span></a></div></div></header><main id="main">${content}</main>${footer()}`;
  const adminLayout = isAdmin ? `
    <aside class="admin-rail" id="admin-rail" aria-label="Admin navigation">
      ${logo(assetVersion)}<div id="admin-nav"></div>
    </aside>
    <div class="admin-body">
      <header class="admin-bar">
        <span class="desk-location">Administration</span>
        <button id="admin-search" aria-haspopup="dialog">Search workspace</button>
        <div class="admin-tools">${appearance}<div id="admin-profile"></div></div>
      </header>
      <main id="main"><div id="team-panel" class="dynamic-panel"><p role="status">Loading workspace…</p></div></main>
    </div>
    <dialog id="desk-confirm" aria-labelledby="confirm-title" aria-describedby="confirm-message"></dialog>
    <dialog id="admin-finder" aria-label="Search workspace"></dialog>` : '';
  const html = `<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><script nonce="${nonce}">if(document.referrer.startsWith(location.origin+'/')&&performance.getEntriesByType('navigation')[0]?.type==='navigate')document.documentElement.classList.add('store-arrival');try{if(localStorage.getItem('cartfletch-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}</script><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f5f9fc"><title>${escape(heading)}</title><meta name="description" content="${escape(description)}"><meta name="robots" content="${privatePage ? 'noindex, nofollow' : 'index, follow'}"><link rel="canonical" href="${escape(canonical + canonicalPath)}"><meta property="og:type" content="${path.startsWith('/product/') && status === 200 ? 'product' : 'website'}"><meta property="og:site_name" content="Cartfletch"><meta property="og:title" content="${escape(heading)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${escape(canonical + canonicalPath)}"><meta property="og:image" content="${escape(socialImage)}"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.ico?v=${assetVersion('favicon.ico')}" type="image/x-icon" sizes="16x16 32x32 48x48"><link rel="icon" href="/favicon.svg?v=${assetVersion('favicon.svg')}" type="image/svg+xml" sizes="any"><link rel="apple-touch-icon" href="/images/apple-touch-icon.png?v=${assetVersion('images/apple-touch-icon.png')}" sizes="180x180"><link rel="stylesheet" href="/style.css?v=${assetVersion('style.css')}"><link rel="stylesheet" href="/gallery.css?v=${assetVersion('gallery.css')}"><link rel="stylesheet" href="/atelier.css?v=${assetVersion('atelier.css')}">${path==='/' || content.includes('data-model=') ? `<script type="importmap" nonce="${nonce}">{"imports":{"three":"/vendor/three.module.js","three/addons/":"/vendor/addons/"}}</script><script type="module" nonce="${nonce}" src="/viewer.js?v=${assetVersion('viewer.js')}"></script>` : ''}<script nonce="${nonce}" src="/vendor/purify.min.js" defer></script><script nonce="${nonce}" src="/workspace.js?v=${assetVersion('workspace.js')}" defer></script>${isAdmin ? `<link rel="stylesheet" href="/admin.css?v=${assetVersion('admin.css')}"><script nonce="${nonce}" src="/admin.js?v=${assetVersion('admin.js')}" defer></script>` : ''}<script nonce="${nonce}" src="/app.js?v=${assetVersion('app.js')}" defer></script>${path === '/' || status === 404 ? `<script nonce="${nonce}" type="module" src="/glacier.js?v=${assetVersion('glacier.js')}"></script>` : ''}${schema.length ? `<script nonce="${nonce}" type="application/ld+json">${safeJson({ '@context': 'https://schema.org', '@graph': schema })}</script>` : ''}</head><body class="${isAdmin ? 'admin-mode' : ''}" id="top" tabindex="-1"><a class="skip" href="#main">Skip to content</a>${isAdmin ? adminLayout : storefront()}<div id="toast" role="status" aria-live="polite"></div></body></html>`;
  return { status, html, productView: path.startsWith('/product/') && status===200 ?
    {content, heading, description, socialImage, url:canonical+canonicalPath, schema} : null };
}
