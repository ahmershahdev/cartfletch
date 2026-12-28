import { parseLink, restoreDraft } from '../session-data';

const origin = 'https://shop.example.test';
const id = '12345678-1234-1234-1234-123456789abc';

test('accepts product and receipt links for this marketplace', () => {
  for (const url of ['cartfletch://product/studio-headphones', origin + '/product/studio-headphones'])
    expect(parseLink(url, origin)).toEqual({ product: 'studio-headphones' });
  for (const url of ['cartfletch://order/' + id, origin + '/orders/' + id])
    expect(parseLink(url, origin)).toEqual({ order: id });
});

test('rejects untrusted origins, malformed IDs and unexpected paths', () => {
  for (const url of [null, 'https://other.test/product/a', origin + '.evil.test/product/a',
    origin + '/product/a/b', 'cartfletch://order/bad', 'cartfletch://product/%2e%2e'])
    expect(parseLink(url, origin)).toBeNull();
  expect(parseLink('/orders/' + id, '')).toBeNull();
});

test('restores cart removals and saved-item changes only for the active session', () => {
  const stored = (items) => JSON.stringify({ token: 'active', items });
  const cart = { bag: 0, lamp: 99 };
  const saved = { bag: false, lamp: true };
  expect(restoreDraft(stored(cart), 'active', 'cart')).toEqual(cart);
  expect(restoreDraft(stored(saved), 'active', 'saved')).toEqual(saved);
  expect(restoreDraft(stored(cart), 'different', 'cart')).toEqual({});
  expect(restoreDraft(stored(cart), null, 'cart')).toEqual({});
  for (const invalid of [null, '{', 'null', stored(null), stored([]), stored(5),
    stored({ lamp: -1 }), stored({ lamp: 100 }), stored({ lamp: 1.5 }), stored({ '../x': 1 })])
    expect(restoreDraft(invalid, 'active', 'cart')).toEqual({});
  expect(restoreDraft(stored(cart), 'active', 'saved')).toEqual({});
});
