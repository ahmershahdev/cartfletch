export const guides = {
  '/faq': [
    'Frequently asked questions',
    'Shopping, delivery and account help for the Cartfletch sandbox.',
    [
      [
        'How do I compare finishes?',
        'Choose a color on a product card. Compare saves that specific finish and size. Select up to three items and open the comparison bar to see their prices, availability and specifications side by side.',
        'Compare products',
        '/compare',
      ],
      [
        'Can I check out as a guest?',
        'Yes. Keep using the same browser session to see guest orders and shipment events. Signing in gives you a saved address book, coupon wallet and account security settings.',
        'Account',
        '/account',
      ],
      [
        'What will shipping cost?',
        'The sandbox charges $7 for orders under $100 and waives shipping at $100 before discounts. Demo tax is 5% of the discounted merchandise total. No real payment is collected.',
        'Review your bag',
        '/cart',
      ],
      [
        'Why did my coupon stop working?',
        'A saved pass can expire, reach its total usage limit or require a higher subtotal. Saving it does not reserve a use. Check eligibility again just before checkout.',
        'Browse offers',
        '/offers',
      ],
      [
        'Why does one order have several shipments?',
        'Each shop prepares its own items. Tracking updates appear separately as items are picked, packed, dispatched and delivered.',
        'Track an order',
        '/tracking',
      ],
      [
        'How do I return part of an order?',
        'Open a delivered order, select the item and enter a quantity and a reason. Check previous requests before submitting.',
        'Return an item',
        '/returns',
      ],
      [
        'How do I protect my account?',
        'Turn on two-factor authentication, store recovery codes separately and revoke sessions you no longer use. Only the primary email can sign in or reset a password.',
        'Security settings',
        '/account#security',
      ],
    ],
  ],
  '/terms': [
    'Terms of service',
    'Demo policy · Cartfletch is a practice marketplace. No money, goods or real contracts change hands.',
    [
      [
        'Using the sandbox',
        'Use synthetic customer details and addresses. Keep your credentials private and do not submit real payment information. Only use accounts and shops you are authorized to manage.',
        'Manage account',
        '/account',
      ],
      [
        'Listings and checkout',
        'Prices are in USD. Each size and finish has separate availability. Your bag is a draft and may change before you submit an order. Review the total, delivery details and discount before checkout.',
        'Review bag',
        '/cart',
      ],
      [
        'Seller guidelines',
        'Use original or authorized images and accurate product details. A new shop can prepare inventory immediately. Listings remain private until vendor approval. Keep fulfillment updates accurate and respond to disputes through the marketplace.',
        'Vendor workspace',
        '/vendor',
        'sellers',
      ],
      [
        'Orders and adjustments',
        'Fulfillment, cancellations, refunds and payouts are simulated. Open your order to see the actions available for its current state.',
        'Order history',
        '/orders',
      ],
      [
        'Getting help',
        'Report listing issues or unexpected account activity to support. Include the product or order reference, never your password or verification code.',
        'Contact support',
        '/support',
      ],
    ],
  ],
  '/privacy': [
    'Privacy policy',
    'Demo policy · What the sandbox stores and how you can manage it.',
    [
      [
        'Your profile',
        'Account records include login details, verified contacts, optional phone, avatar and saved addresses. Passwords are hashed. Avoid entering sensitive personal data into the sandbox.',
        'Account settings',
        '/account',
      ],
      [
        'Orders and activity',
        'The development database retains orders, address snapshots, support conversations and operational audit history. Removing a saved address does not change earlier orders. No automatic account deletion period is promised.',
        'Order history',
        '/orders',
      ],
      [
        'Browser storage',
        'A session cookie links your browser to its bag and access permissions. Theme, recent searches and product comparisons can stay on this device. Clear site data to remove those local preferences. Guest order access depends on the session.',
        'See saved items',
        '/saved',
      ],
      [
        'Optional services',
        'Requesting the map loads tiles from OpenStreetMap. The tile service receives your network address and the area displayed. Typed address text is not submitted for geocoding. Configured email and CAPTCHA services may process verification requests.',
        'Manage addresses',
        '/account#addresses',
      ],
      [
        'Your controls',
        'Export your account data, change notifications and revoke other sessions. Use support for requests about records you cannot manage in the interface.',
        'Data controls',
        '/account#privacy',
      ],
    ],
  ],
  '/warranty': [
    'Warranty guide',
    'Demo policy · Report a fault or shipping damage. This sandbox provides no commercial warranty.',
    [
      [
        'Start with the order',
        'Find the delivered item and confirm its short product code, finish and size. Check the description and compare the specification with what you expected.',
        'Find an order',
        '/orders',
      ],
      [
        'Fault or damage',
        'Describe the fault, when you noticed it and whether it affects normal use. For a simulated transit issue include the shipment reference. Do not share account credentials.',
        'Report a problem',
        '/support',
      ],
      [
        'Changes of mind',
        'A different color preference, sizing issue or change of mind belongs in the returns workflow. Return eligibility is checked against the original item.',
        'Start a return',
        '/returns',
      ],
      [
        'After review',
        'Check your ticket for a response and your order for any approved adjustment. No real replacement, repair or payment is issued.',
        'Support history',
        '/support',
      ],
    ],
  ],
};

const topics = [
  ['/faq', 'Questions'],
  ['/returns', 'Returns'],
  ['/warranty', 'Warranty'],
  ['/terms', 'Terms'],
  ['/privacy', 'Privacy'],
];

function careArtwork(path) {
  const shield = path === '/warranty' || path === '/privacy';
  const symbol = {
    '/returns': 'M128 126h24a12 12 0 0 1 0 24h-16m1-33-10 9 10 10',
    '/tracking': 'M128 139h36m-10-10 10 10-10 10',
    '/faq': 'M133 130c0-17 25-17 25-2 0 9-13 9-13 18m0 9v1',
    '/support': 'M129 139h1m14 0h1m14 0h1',
    '/terms': 'M129 126h30m-30 12h30m-30 12h17',
  };
  return `<svg class="care-art" aria-hidden="true" viewBox="0 0 330 240" fill="none">
    <defs>
      <linearGradient id="face" x2=".8" y2="1"><stop stop-color="#729cff"/><stop offset=".5" stop-color="#345bea"/><stop offset="1" stop-color="#172da8"/></linearGradient>
      <linearGradient id="edge" x2="1" y2=".4"><stop stop-color="#0d1d73"/><stop offset=".7" stop-color="#2945b9"/><stop offset="1" stop-color="#5c83ff"/></linearGradient>
      <radialGradient id="shade"><stop stop-color="#101953" stop-opacity=".42"/><stop offset="1" stop-color="#101953" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="169" cy="209" rx="124" ry="19" fill="url(#shade)"/>
    <g stroke="currentColor" opacity=".24">
      <ellipse cx="164" cy="124" rx="161" ry="55" transform="rotate(-19 164 124)"/>
      <path d="M24 87h18m-9-9v18M285 165h12m-6-6v12"/>
    </g>
    ${
      shield
        ? `<g transform="rotate(10 164 119)">
      <path fill="url(#edge)" d="M87 56 162 22l19 1 70 31v55q0 70-78 99h-17L87 58Z"/>
      <path fill="url(#face)" stroke="#a2c3ff" stroke-width="2" d="m86 56 76-34 72 34v52q0 62-78 100-70-37-70-100Z"/>
      <path stroke="#fff" opacity=".32" stroke-width="2" d="m96 63 66-30 62 30v45q0 55-68 89-60-34-60-89Z"/>
      <path stroke="#e4ff85" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" d="m129 110 22 22 42-51"/>
    </g>`
        : `<path fill="url(#edge)" d="m77 68 107 15 75-19v102l-76 42-106-38Z"/>
      <path fill="url(#face)" d="m77 68 107 33-1 107-106-38Z"/>
      <path fill="#95b4ff" d="m77 68 79-38 103 34-75 37Z"/>
      <path fill="#e4ff85" d="m119 48 19-9 102 34-18 9Z"/>
      <path fill="#b3d538" d="m222 82 18-9v38l-9 1-9 8Z"/>
      <path transform="translate(-13 -49) skewY(18)" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="${symbol[path]}"/>`
    }
  </svg>`;
}

export function careHeader(path, title, description) {
  return `<header class="care-cover">
    <div><a class="care-label" href="/faq">Customer care</a><h1>${title}</h1>
      <p>${description}</p></div>${careArtwork(path)}
    </header>
    <nav class="care-menu" aria-label="Customer care">${topics
      .map(
        ([url, label]) =>
          `<a href="${url}" ${url === path ? 'aria-current="page"' : ''}>${label}</a>`,
      )
      .join('')}</nav>`;
}

export function guidePage(path, escape) {
  const [title, description, sections] = guides[path];
  const faq = path === '/faq';
  const warranty = path === '/warranty';
  const intro = faq
    ? '<label>Filter questions<input type="search" id="faq-filter" placeholder="Try shipping or coupons"></label><p hidden id="faq-empty">No matching questions. <a href="/support">Contact support</a></p>'
    : warranty
      ? '<h2>Damaged or faulty?</h2><p>Have your order number and product code ready. Tell support what happened and when you noticed it.</p><a href="/support" class="button">Report a problem →</a>'
      : `<h2>On this page</h2><nav class="care-index" aria-label="On this page">${sections
          .map(([label, , , , id], i) => `<a href="#${id || 'topic-' + i}">${escape(label)}</a>`)
          .join('')}</nav>`;
  return `<article class="section care">${careHeader(path, title, description)}
    <div class="care-layout"><aside class="guide-tools">${intro}</aside>
    <div class="${faq ? 'reading' : 'chapters'}">${sections
      .map(([label, body, link, url, id], i) => {
        const number = `<span aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>`;
        const text = `<p>${escape(body)}</p><a class="text-link" href="${url}">${link} →</a>`;
        return faq
          ? `<details ${i === 0 ? 'open' : ''}><summary>${number}${escape(label)}</summary>${text}</details>`
          : `<section id="${id || 'topic-' + i}">${number}<div><h2>${escape(label)}</h2>${text}</div></section>`;
      })
      .join('')}</div></div>
  </article>`;
}
