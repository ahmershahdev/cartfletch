import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import * as SecureStore from 'expo-secure-store';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: () => ({ remove: jest.fn() }),
  getPermissionsAsync: async () => ({ granted: false }),
  requestPermissionsAsync: async () => ({ granted: false }),
  setNotificationChannelAsync: async () => {},
  AndroidImportance: { DEFAULT: 3 },
  dismissAllNotificationsAsync: async () => {},
}));
jest.mock('expo-font', () => ({ useFonts: () => [true] }));
jest.mock('expo-camera', () => ({
  CameraView: (props) =>
    require('react').createElement(require('react-native').View, {
      ...props,
      testID: 'catalog-camera',
    }),
  useCameraPermissions: () => [{ granted: false }, mockRequestCamera],
}));
jest.mock('expo-image', () => ({ Image: require('react-native').View }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'test-uuid-1234567890' }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: require('react-native').View,
  SafeAreaView: require('react-native').View,
}));
process.env.EXPO_PUBLIC_API_ORIGIN = 'https://localhost.test';
const mockRequestCamera = jest.fn(async () => ({ granted: false }));
const App = require('../App').default;
const product = {
  id: 'studio-headphones',
  name: 'Studio Wireless Headphones',
  seller: 'Studio',
  category: 'Technology',
  price: 10000,
  stock: 3,
  image: 'headphones',
  description: 'Synthetic headphone description',
  barcode: '810000000000',
  attributes_json: '{}',
  reviews: [],
  variants: [],
};
const quote = {
  items: [],
  total: 0,
  subtotal: 0,
  shipping: 0,
  discount: 0,
  tax: 0,
  count: 0,
  revision: 'empty',
};
let history;
let cart;
let identity;
beforeEach(() => {
  history = [];
  cart = { ...quote };
  identity = {
    user: null,
    csrf: 'csrf',
    token: 'session',
    cart,
    wishlist: [],
    captcha: { mode: 'off' },
    preferences: { personalized: 1, push: 0, campaigns: 0 },
  };
  global.fetch = jest.fn(async (url, opts) => {
    const path = new URL(url).pathname;
    let result;
    if (path === '/api/session') result = { ...identity, cart };
    else if (path === '/api/catalog') result = [product];
    else if (path.startsWith('/api/products/')) result = product;
    else if (path === '/api/cart' && opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      cart = {
        ...quote,
        items: [{ ...product, qty: body.qty }],
        count: body.qty,
        subtotal: product.price * body.qty,
        total: product.price * body.qty + 500,
        tax: 500,
        revision: 'filled',
      };
      result = cart;
    } else if (path === '/api/wishlist') {
      identity.wishlist = [product.id];
      result = { saved: true };
    } else if (path === '/api/cart') result = cart;
    else if (path === '/api/cart/reserve')
      result = { id: 'hold-test', expiresAt: Date.now() + 600000 };
    else if (path === '/api/checkout') {
      const body = JSON.parse(opts.body);
      if (body.paymentMethod === 'sandbox-decline')
        return {
          ok: false,
          status: 402,
          json: async () => ({ error: 'The sandbox payment was declined.' }),
        };
      result = {
        id: '12345678-1234-1234-1234-123456789abc',
        status: 'confirmed',
        payment: 'sandbox-paid',
        total: cart.total,
        items: cart.items.map((p) => ({ ...p, product: p.id, status: 'confirmed' })),
        shipments: [],
        disputes: [],
        returns: [],
      };
      cart = { ...quote };
    } else if (path === '/api/login') {
      result = {
        challengeId: 'test-challenge',
        purpose: 'login',
        delivery: 'sandbox',
        expiresAt: Date.now() + 600000,
        resendAt: Date.now() + 60000,
      };
    } else if (path === '/api/email/verify') {
      identity = {
        ...identity,
        user: {
          id: 'mock-user',
          name: 'Native Shopper',
          email: 'shopper@example.test',
          role: 'shopper',
        },
        token: 'verified-session',
      };
      result = identity;
    } else if (path === '/api/logout') {
      identity = { ...identity, user: null, token: 'guest-session' };
      result = identity;
    } else if (path === '/api/orders') result = history;
    else if (path.startsWith('/api/orders/'))
      result = history.find((row) => row.id === path.split('/').pop());
    else if (path === '/api/reviews') result = { published: true };
    else if (path === '/api/appeals') result = { id: 'appeal-1' };
    else if (path === '/api/operations')
      result = {
        items: [{ ...product, version: 0 }],
        lines: [],
        metrics: { products: 1, units: 3, orders: 0 },
      };
    else if (path === '/api/operations/scan') result = { ...product, stock: 4 };
    else if (path === '/api/operations/stock') result = { ...product, stock: 4 };
    else if (path === '/api/notifications')
      result = [{ id: 'notice-1', title: 'Order update', body: 'Your order is ready', read: 0 }];
    else if (path === '/api/notifications/read') result = { updated: true };
    else if (path === '/api/preferences') {
      if (opts.method === 'POST') identity.preferences = JSON.parse(opts.body);
      result = identity.preferences;
    } else throw Error('Unexpected application endpoint ' + path);
    return { ok: true, json: async () => result };
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  SecureStore.getItemAsync.mockReset().mockResolvedValue(null);
});

test('a cold product link uses the restored session and fetches the item once', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValueOnce('cartfletch://product/' + product.id);
  SecureStore.getItemAsync.mockImplementation(async (key) =>
    key === 'cartfletch.session' ? 'session' : '{corrupt',
  );
  await render(<App />);
  await screen.findByText('Synthetic headphone description');
  const requests = global.fetch.mock.calls.filter(([url]) => url.includes('/api/products/'));
  expect(requests).toHaveLength(1);
  expect(requests[0][1].headers.Authorization).toBe('Bearer session');
  expect(global.fetch.mock.calls.some(([url]) => url.endsWith('/api/catalog'))).toBe(true);
});

test('loads catalog, scans with denied camera, opens detail, saves and enters bag', async () => {
  await render(<App />);
  await waitFor(
    () => expect(screen.getByLabelText('View Studio Wireless Headphones')).toBeTruthy(),
    { timeout: 10000 },
  );
  await fireEvent.press(screen.getByText('Scan'));
  await screen.findByText('Camera access denied. Enter a barcode in search instead.');
  await fireEvent.press(screen.getByLabelText('View Studio Wireless Headphones'));
  await screen.findByText('Synthetic headphone description');
  await fireEvent.press(screen.getByText('Save product'));
  await waitFor(() => expect(screen.getByText('Remove from saved')).toBeTruthy());
  await fireEvent.press(screen.getByText('Add to bag'));
  await waitFor(() =>
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/cart'),
      expect.any(Object),
    ),
  );
  await fireEvent.press(screen.getByText('Bag'));
  await screen.findByText('Your bag.');
  expect(screen.getByText('Continue to checkout')).toBeTruthy();
  await fireEvent.press(screen.getByText('Continue to checkout'));
  await screen.findByText('Checkout.');
  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Native Shopper');
  await fireEvent.changeText(screen.getByLabelText('Email address'), 'shopper@example.test');
  await fireEvent.changeText(screen.getByLabelText('Shipping address'), '100 Synthetic Street');
  await fireEvent.press(screen.getByText('Payment: successful card'));
  await fireEvent.press(screen.getByText('Place sandbox order'));
  await screen.findByText('The sandbox payment was declined.');
  await fireEvent.press(screen.getByText('Payment: declined card'));
  await fireEvent.press(screen.getByText('Place sandbox order'));
  await screen.findByText('Order 12345678.');
  expect(screen.getByText('confirmed · sandbox-paid')).toBeTruthy();
});
test('account view supports sign-in and registration presentation', async () => {
  await render(<App />);
  await screen.findByText('Find your kind of good.');
  await fireEvent.press(screen.getByText('Account'));
  expect(screen.getByText('Welcome back.')).toBeTruthy();
  expect(screen.getByLabelText('Email address')).toBeTruthy();
  expect(screen.getByLabelText('Password')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Email address'), 'shopper@example.test');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'unique-password-123');
  await fireEvent.press(screen.getByText('Sign in'));
  await screen.findByText('Check your inbox.');
  await fireEvent.changeText(screen.getByLabelText('Verification code'), '123456');
  await fireEvent.press(screen.getByText('Verify email'));
  await screen.findByText('Hello, Native Shopper.');
  await fireEvent.press(screen.getByText('Preferences'));
  await screen.findByText('Preferences.');
  await fireEvent.press(screen.getByText('Dark'));
  await fireEvent.press(screen.getByText('Save preferences'));
  await screen.findByText('Preferences saved.');
  await fireEvent.press(screen.getByText('Account'));
  await screen.findByText('Hello, Native Shopper.');
  await fireEvent.press(screen.getByText('Notifications'));
  await screen.findByText('Order update');
  await fireEvent.press(screen.getByText('Mark as read'));
  await fireEvent.press(screen.getByText('Account'));
  await screen.findByText('Hello, Native Shopper.');
  await fireEvent.press(screen.getByText('Sign out'));
  await screen.findByText('Welcome back.');
});

test('catalog image failure keeps the product link usable and detail retries the image', async () => {
  await render(<App />);
  const card = await screen.findByLabelText('View Studio Wireless Headphones');
  const image = screen.getByLabelText(product.name);
  expect(image.props.cachePolicy).toBe('disk');
  await fireEvent(image, 'error', { error: 'Invalid image' });
  expect(screen.getByLabelText(product.name + ' · Image unavailable')).toBeTruthy();
  await fireEvent.press(card);
  await screen.findByText('Synthetic headphone description');
  expect(screen.getByLabelText(product.name).props.source.uri).toContain('?rev=');
});

test('resuming refreshes the catalog and saved drafts require confirmation', async () => {
  const listener = AppState.addEventListener;
  const start = listener.mock.calls.length;
  await render(<App />);
  await fireEvent.press(await screen.findByLabelText('View Studio Wireless Headphones'));
  await screen.findByText('Synthetic headphone description');
  global.fetch.mockRejectedValueOnce(Error('offline'));
  await fireEvent.press(screen.getByText('Save product'));
  await screen.findByText('Saved as an offline interest draft.');
  const change = listener.mock.calls.slice(start).find(([name]) => name === 'change')[1];
  global.fetch.mockClear();
  await act(async () => change('background'));
  expect(global.fetch).not.toHaveBeenCalled();
  await act(async () => change('active'));
  await waitFor(() =>
    expect(global.fetch.mock.calls.some(([url]) => url.endsWith('/catalog'))).toBe(true),
  );
  await waitFor(() => expect(screen.queryByText(/Offline ·/)).toBeNull());
  expect(identity.wishlist).toEqual([]);
  await fireEvent.press(screen.getByText('Saved'));
  await fireEvent.press(await screen.findByText('Confirm offline saved finds'));
  await screen.findByText('Saved finds synchronized.');
  expect(identity.wishlist).toEqual([product.id]);
});

test('offline quantity draft is explicitly confirmed after reconnecting', async () => {
  await render(<App />);
  await screen.findByLabelText('View Studio Wireless Headphones');
  global.fetch.mockRejectedValueOnce(Error('offline'));
  await fireEvent.press(screen.getByLabelText('Add Studio Wireless Headphones to bag'));
  await screen.findByText('Saved as an offline draft. Confirm it after reconnecting.');
  await fireEvent.press(screen.getByText('Bag'));
  await screen.findByText('Offline draft changes');
  await fireEvent.press(screen.getByText('Confirm draft changes'));
  await screen.findByText('Draft bag confirmed.');
  expect(screen.getByText('Continue to checkout')).toBeTruthy();
});
test('compare products from catalog', async () => {
  await render(<App />);
  await screen.findByLabelText('View Studio Wireless Headphones');
  await fireEvent.press(screen.getByText('Compare'));
  await fireEvent.press(screen.getByText('Compare 1 product'));
  await screen.findByText('Compare products.');
  expect(screen.getByText('Studio Wireless Headphones')).toBeTruthy();
  await fireEvent.press(screen.getByText('Remove from comparison'));
  expect(screen.queryByText('Studio Wireless Headphones')).toBeNull();
});
test('restricted account can submit an appeal', async () => {
  identity.user = {
    id: 'restricted-user',
    name: 'Restricted',
    email: 'restricted@example.test',
    role: 'shopper',
    restricted: true,
    restrictionReason: 'Synthetic test restriction',
  };
  await render(<App />);
  await screen.findByText('Account restricted.');
  await fireEvent.changeText(
    screen.getByLabelText('Appeal'),
    'Please review my account restriction.',
  );
  await fireEvent.press(screen.getByText('Submit appeal'));
  expect(await screen.findByText('Appeal submitted.')).toBeTruthy();
});

test('seller operations allow barcode receiving through authenticated native API', async () => {
  identity.user = {
    id: 'seller-user',
    name: 'Warehouse Seller',
    email: 'seller@example.test',
    role: 'seller',
    seller: 'Studio',
  };
  await render(<App />);
  await screen.findByText('Find your kind of good.');
  await fireEvent.press(screen.getByText('Account'));
  await screen.findByText('Hello, Warehouse Seller.');
  await fireEvent.press(screen.getByText('Shop operations'));
  await screen.findByText('Operations.');
  await fireEvent.changeText(screen.getByLabelText('Barcode'), '810000000000');
  await fireEvent.changeText(screen.getByLabelText('Receive quantity'), '2');
  await fireEvent.press(screen.getByText('Receive stock'));
  await screen.findByText('Scan recorded.');
  expect(global.fetch).toHaveBeenCalledWith(
    expect.stringContaining('/api/operations/scan'),
    expect.objectContaining({ method: 'POST' }),
  );
});

async function openShopperAccount() {
  identity.user = {
    id: 'buyer',
    name: 'Test Shopper',
    email: 'buyer@example.test',
    role: 'shopper',
  };
  await render(<App />);
  await screen.findByText('Find your kind of good.');
  await fireEvent.press(screen.getByText('Account'));
  await screen.findByText('Hello, Test Shopper.');
}
test('denying notifications keeps push disabled and explains that in-app updates still work', async () => {
  await openShopperAccount();
  await fireEvent.press(screen.getByText('Preferences'));
  await screen.findByText('Device notifications');
  await fireEvent(screen.getByLabelText('Device notifications'), 'valueChange', true);
  await fireEvent.press(screen.getByText('Save preferences'));
  await screen.findByText(/permission was denied/);
  expect(identity.preferences.push).toBe(false);
  expect(screen.getByLabelText('Device notifications').props.value).toBe(false);
});

test('order history shows both shipments and limits verified reviews to delivered items', async () => {
  history = [
    {
      id: 'a1b2c3d4-1234-1234-1234-123456789abc',
      status: 'shipped',
      payment: 'sandbox-paid',
      total: 12300,
      returns: [],
      disputes: [],
      shipments: ['Studio', 'Workshop'].map((seller, i) => ({
        id: 'shipment-' + i,
        seller,
        tracking: 'TRACK-' + i,
        events: [{ status: i ? 'shipped' : 'delivered', created: 1750000000000 }],
      })),
      items: [
        { product: product.id, name: product.name, price: 10000, qty: 1, status: 'delivered' },
        { product: 'case', name: 'Case', price: 2300, qty: 1, status: 'shipped' },
      ],
    },
  ];
  await openShopperAccount();
  await fireEvent.press(screen.getByText('Your orders'));
  await fireEvent.press(await screen.findByText('Order A1B2C3D4'));
  await screen.findByText('Studio · TRACK-0');
  expect(screen.getByText('Workshop · TRACK-1')).toBeTruthy();
  expect(screen.getAllByText('Publish verified review')).toHaveLength(1);
  await fireEvent.changeText(screen.getByLabelText('Review'), 'Comfortable on long train rides.');
  await fireEvent.press(screen.getByText('Publish verified review'));
  await screen.findByText('Review published.');
  expect(global.fetch).toHaveBeenCalledWith(
    expect.stringContaining('/api/reviews'),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        product: product.id,
        rating: 5,
        body: 'Comfortable on long train rides.',
      }),
    }),
  );
});
test('typed barcode narrows the native catalog after camera denial', async () => {
  await render(<App />);
  await screen.findByLabelText('View Studio Wireless Headphones');
  await fireEvent.press(screen.getByText('Scan'));
  await screen.findByText(/Camera access denied/);
  const search = screen.getByPlaceholderText('Search products or barcode');
  await fireEvent.changeText(search, '999999999999');
  await screen.findByText('No products match your search.');
  await fireEvent.changeText(search, product.barcode);
  await screen.findByLabelText('View Studio Wireless Headphones');
});

test('a product QR scan resets category filters and searches by product ID', async () => {
  mockRequestCamera.mockResolvedValueOnce({ granted: true });
  await render(<App />);
  await screen.findByLabelText('View Studio Wireless Headphones');
  await fireEvent.press(screen.getByRole('button', { name: 'Living' }));
  await screen.findByText('No products match your search.');
  await fireEvent.press(screen.getByText('Scan'));
  await fireEvent(await screen.findByTestId('catalog-camera'), 'barcodeScanned', {
    data: 'cartfletch://product/' + product.id,
  });
  await screen.findByLabelText('View Studio Wireless Headphones');
  expect(screen.getByPlaceholderText('Search products or barcode').props.value).toBe(product.id);
  expect(screen.queryByTestId('catalog-camera')).toBeNull();
});
