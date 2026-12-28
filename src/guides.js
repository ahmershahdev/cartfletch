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
    'Demo policy · Practice a product issue report. This sandbox provides no commercial warranty.',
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

export function guidePage([title, description, sections], escape) {
  return `<article class="section reading"><header><h1>${title}</h1><p>${description}</p>
    <nav aria-label="Customer care">${[['/faq','Questions'],['/returns','Returns'],['/warranty','Warranty'],['/terms','Terms'],['/privacy','Privacy']].map(([href,label])=>`<a href="${href}" ${guides[href]?.[0]===title?'aria-current="page"':''}>${label}</a>`).join('')}</nav></header>
    <div>${title === 'Frequently asked questions' ? '<label>Filter questions<input type="search" id="faq-filter" placeholder="Try shipping or coupons"></label><p hidden id="faq-empty">No matching questions. <a href="/support">Contact support</a></p>' : ''}
    ${sections.map(([label, body, link, url, id], i) => `<details id="${id || 'topic-' + i}" ${i === 0 || id ? 'open' : ''}><summary><span aria-hidden="true">${String(i+1).padStart(2,'0')}</span>${escape(label)}</summary><p>${escape(body)}</p><a class="text-link" href="${url}">${link} →</a></details>`).join('')}</div>
  </article>`;
}
