import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Linking,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Switch,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
import { Image } from 'expo-image';
import { useFonts } from 'expo-font';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseLink, restoreDraft } from './session-data';
import NativeInput from './components/NativeInput';
import { requestJson } from './request';

function CatalogImage({ source, accessibilityLabel, ...props }) {
  const [failedUri, setFailedUri] = useState(null);
  if (failedUri === source.uri) {
    return (
      <Image
        {...props}
        source={require('./assets/icon.png')}
        contentFit="contain"
        accessibilityLabel={accessibilityLabel + ' · Image unavailable'}
      />
    );
  }
  return (
    <Image
      {...props}
      source={source}
      cachePolicy="disk"
      accessibilityLabel={accessibilityLabel}
      onError={() => setFailedUri(source.uri)}
    />
  );
}

const API = (process.env.EXPO_PUBLIC_API_ORIGIN || '').replace(/\/$/, '');
const categories = ['All', 'Technology', 'Living', 'Style', 'Everyday'];
const money = (cents) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
const colors = {
  light: {
    bg: '#f3f7fc',
    paper: '#fff',
    ink: '#163b61',
    muted: '#526a81',
    line: '#d5e3ef',
    accent: '#a4d8ff',
  },
  dark: {
    bg: '#091321',
    paper: '#14253a',
    ink: '#edf5ff',
    muted: '#a7bfd6',
    line: '#2c455e',
    accent: '#a4d8ff',
  },
};

function Marketplace() {
  const [theme, setTheme] = useState('light');
  const palette = colors[theme];
  const [fontsLoaded] = useFonts({
    InstrumentSerif: require('./assets/fonts/instrument-serif.ttf'),
    DMSans: require('./assets/fonts/dm-sans-regular.ttf'),
    DMSansSemibold: require('./assets/fonts/dm-sans-semibold.ttf'),
  });
  const s = styles(palette, fontsLoaded);
  const [screen, setScreen] = useState('Shop'),
    [catalog, setCatalog] = useState([]),
    [identity, setIdentity] = useState(null),
    [mediaRevision, setMediaRevision] = useState('glacier'),
    [selected, setSelected] = useState(null),
    [category, setCategory] = useState('All'),
    [query, setQuery] = useState(''),
    [busy, setBusy] = useState(true),
    [message, setMessage] = useState(''),
    [offline, setOffline] = useState(false),
    [orders, setOrders] = useState([]),
    [compared, setCompared] = useState([]),
    [notices, setNotices] = useState([]),
    [preferences, setPreferences] = useState(null),
    [savedDrafts, setSavedDrafts] = useState({}),
    [scanMode, setScanMode] = useState('catalog'),
    [paymentMethod, setPaymentMethod] = useState('sandbox-card'),
    [tickets, setTickets] = useState([]),
    [order, setOrder] = useState(null),
    [ops, setOps] = useState(null),
    [permission, requestPermission] = useCameraPermissions(),
    [scanning, setScanning] = useState(false),
    [drafts, setDrafts] = useState({}),
    [registration, setRegistration] = useState(false),
    [resetMode, setResetMode] = useState(false),
    [authChallenge, setAuthChallenge] = useState(null),
    [clock, setClock] = useState(Date.now()),
    [fields, setFields] = useState({
      name: '',
      email: '',
      password: '',
      code: '',
      address: '',
      coupon: '',
    });
  useEffect(() => {
    if (!authChallenge) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [authChallenge]);
  const session = useRef({ token: null, csrf: null }),
    startup = useRef(null),
    identityRef = useRef(null),
    scanLock = useRef(false),
    operation = useRef(false),
    checkoutKey = useRef(null),
    draftsRef = useRef({}),
    savedDraftsRef = useRef({}),
    scanEvent = useRef(null),
    searchEpoch = useRef(0),
    noticeLock = useRef(false);
  const field = (key, value) => setFields((previous) => ({ ...previous, [key]: value }));
  function commitIdentity(value) {
    identityRef.current = value;
    setIdentity(value);
    if (value.imageRevision) {
      setMediaRevision(value.imageRevision);
      void AsyncStorage.setItem('cartfletch.media.revision', value.imageRevision).catch(() => {});
    }
  }
  async function call(path, data, extra = {}) {
    if (!API || (!__DEV__ && !API.startsWith('https://')))
      throw Error('Configure EXPO_PUBLIC_API_ORIGIN with a secure server URL.');
    const headers = { Accept: 'application/json', 'X-Cartfletch-Client': 'native', ...extra };
    if (session.current.token) headers.Authorization = `Bearer ${session.current.token}`;
    if (data !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = session.current.csrf || '';
    }
    let response, result;
    try {
      ({ response, result } = await requestJson(API + '/api' + path, {
        method: data === undefined ? 'GET' : 'POST',
        headers,
        body: data === undefined ? undefined : JSON.stringify(data),
      }));
    } catch (error) {
      if (error instanceof SyntaxError) throw Error('Unable to read the server response.');
      setOffline(true);
      throw Error('Connection unavailable. Your confirmed bag is preserved.');
    }
    setOffline(false);
    if (!response.ok) {
      const error = Error(result.error || 'Request failed.');
      error.status = response.status;
      throw error;
    }
    return result;
  }
  async function saveSession(result) {
    const previous = session.current.token;
    const priorUser = identityRef.current?.user?.id;
    if (priorUser && priorUser !== result.user?.id) {
      setOrder(null);
      setOrders([]);
      setOps(null);
      setTickets([]);
      setNotices([]);
      setPreferences(null);
      setScreen('Account');
    }
    if (result.token) {
      session.current.token = result.token;
      await SecureStore.setItemAsync('cartfletch.session', result.token);
    }
    session.current.csrf = result.csrf;
    commitIdentity(result);
    if (result.token && previous !== result.token && previous) {
      draftsRef.current = {};
      setDrafts({});
      await SecureStore.deleteItemAsync('cartfletch.drafts');
      savedDraftsRef.current = {};
      setSavedDrafts({});
      await SecureStore.deleteItemAsync('cartfletch.saved-drafts');
    }
    return result;
  }
  async function connect() {
    const prior = session.current.token;
    try {
      const result = await call('/session');
      if (session.current.token === prior) {
        await saveSession(result);
        if (result.user && !result.user.restricted && result.preferences?.push)
          void refreshDeviceNotices(result).catch(() => {});
        setMessage('');
      }
    } catch (error) {
      setMessage(error.message);
    }
  }
  async function refreshDeviceNotices(profile) {
    if (noticeLock.current) return;
    noticeLock.current = true;
    try {
      const permission = await Notifications.getPermissionsAsync();
      if (!permission.granted) return;
      const latest = await call('/notifications');
      if (identityRef.current?.user?.id !== profile.user.id) return;
      setNotices(latest);
      const key = 'cartfletch.notices.' + profile.user.id;
      const prior = JSON.parse((await SecureStore.getItemAsync(key)) || '[]');
      for (const n of latest.filter((n) => !n.read && !prior.includes(n.id)).slice(0, 10)) {
        if (identityRef.current?.user?.id !== profile.user.id) return;
        await Notifications.scheduleNotificationAsync({
          identifier: n.id,
          content: {
            title: 'Cartfletch update',
            body: 'Open Cartfletch to view your latest activity.',
            data: { screen: 'Notifications' },
          },
          trigger: null,
        });
        prior.push(n.id);
      }
      await SecureStore.setItemAsync(key, JSON.stringify(prior.slice(-100)));
    } finally {
      noticeLock.current = false;
    }
  }
  async function savePreferences() {
    await run(async () => {
      const next = Object.fromEntries(Object.entries(preferences).map(([k, v]) => [k, Boolean(v)]));
      let denied = false;
      if (next.push) {
        if (Platform.OS === 'android')
          await Notifications.setNotificationChannelAsync('default', {
            name: 'Cartfletch activity',
            importance: Notifications.AndroidImportance.DEFAULT,
          });
        const permission = await Notifications.requestPermissionsAsync();
        if (!permission.granted) {
          next.push = false;
          denied = true;
        }
      }
      setPreferences(await call('/preferences', next));
      await connect();
      if (!next.push) await Notifications.dismissAllNotificationsAsync();
      setMessage(denied
        ? 'Device notifications are off because permission was denied. In-app updates remain available.'
        : 'Preferences saved.');
    });
  }
  const loadCatalog = useCallback(async () => {
    const epoch = ++searchEpoch.current;
    try {
      const result = await call('/catalog');
      for (let page = 2; result.length === (page - 1) * 200; page++) {
        const more = await call('/catalog?limit=200&page=' + page);
        if (!more.length || more[0].id === result[0].id) break;
        result.push(...more);
      }
      if (epoch !== searchEpoch.current) return;
      setCatalog(result);
      await AsyncStorage.setItem('cartfletch.public.catalog', JSON.stringify(result));
    } catch (error) {
      if (epoch !== searchEpoch.current) return;
      const cached = await AsyncStorage.getItem('cartfletch.public.catalog');
      if (cached)
        try {
          setCatalog(JSON.parse(cached));
        } catch {}
      setMessage(error.message);
    }
  }, []);
  useEffect(() => {
    let live = true;
    startup.current = (async () => {
      try {
        session.current.token = await SecureStore.getItemAsync('cartfletch.session');
        const savedTheme = await AsyncStorage.getItem('cartfletch.theme');
        if (['light', 'dark'].includes(savedTheme)) setTheme(savedTheme);
        const cachedRevision = await AsyncStorage.getItem('cartfletch.media.revision');
        if (cachedRevision) setMediaRevision(cachedRevision);
        const [draft, interests] = await Promise.all([
          SecureStore.getItemAsync('cartfletch.drafts'),
          SecureStore.getItemAsync('cartfletch.saved-drafts'),
        ]);
        if (!live) return;
        draftsRef.current = restoreDraft(draft, session.current.token, 'cart');
        savedDraftsRef.current = restoreDraft(interests, session.current.token, 'saved');
        setDrafts(draftsRef.current);
        setSavedDrafts(savedDraftsRef.current);
        await Promise.all([connect(), loadCatalog()]);
      } catch (error) {
        if (live) setMessage(error.message);
      } finally {
        if (live) setBusy(false);
      }
    })();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !operation.current) {
        void connect();
        void loadCatalog();
      }
    });
    return () => {
      live = false;
      app.remove();
    };
  }, [loadCatalog]);
  useEffect(() => {
    let latest = 0;
    async function open(url) {
      const link = parseLink(url, API);
      if (!link) return;
      const request = ++latest;
      try {
        await startup.current;
        if (request !== latest) return;
        const result = await call(link.order ? '/orders/' + link.order : '/products/' + link.product);
        if (request !== latest) return;
        if (link.order) {
          setOrder(result);
          setScreen('Order');
        } else {
          setSelected(result);
          setScreen('Detail');
        }
      } catch (error) {
        if (request === latest) setMessage(error.message);
      }
    }
    const sub = Linking.addEventListener('url', (event) => open(event.url));
    const notification = Notifications.addNotificationResponseReceivedListener(() => {
      if (identityRef.current?.user) {
        setScreen('Notifications');
        void run(async () => setNotices(await call('/notifications')));
      }
    });
    Linking.getInitialURL().then((url) => !latest && open(url)).catch(() => {});
    return () => {
      latest++;
      sub.remove();
      notification.remove();
    };
  }, []);
  async function run(action) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(error.message);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  async function rememberDraft(product, qty) {
    const next = { ...draftsRef.current, [product]: qty };
    draftsRef.current = next;
    setDrafts(next);
    await SecureStore.setItemAsync(
      'cartfletch.drafts',
      JSON.stringify({ token: session.current.token, items: next }),
    );
    setMessage('Saved as an offline draft. Confirm it after reconnecting.');
  }
  async function setCart(product, qty) {
    const result = await call('/cart', { product, qty });
    commitIdentity({ ...identityRef.current, cart: result });
  }
  async function changeCart(product, qty) {
    if (qty < 0 || qty > 99) return;
    await run(async () => {
      if (offline) {
        await rememberDraft(product, qty);
        return;
      }
      try {
        await setCart(product, qty);
      } catch (error) {
        if (error.message.startsWith('Connection unavailable')) await rememberDraft(product, qty);
        else throw error;
      }
    });
  }
  async function syncDrafts() {
    await run(async () => {
      await saveSession(await call('/session'));
      const next = { ...draftsRef.current };
      for (const [id, qty] of Object.entries(next)) {
        await setCart(id, qty);
        delete next[id];
        draftsRef.current = { ...next };
        setDrafts({ ...next });
        await SecureStore.setItemAsync(
          'cartfletch.drafts',
          JSON.stringify({ token: session.current.token, items: next }),
        );
      }
      setMessage('Draft bag confirmed.');
    });
  }
  async function toggleSave(product) {
    await run(async () => {
      const saved = !(
        savedDraftsRef.current[product] ?? identityRef.current?.wishlist.includes(product)
      );
      if (offline) {
        await saveInterestDraft(product, saved);
        return;
      }
      try {
        await call('/wishlist', { product, saved });
      } catch (error) {
        if (error.message.includes('Connection unavailable')) {
          await saveInterestDraft(product, saved);
          return;
        }
        throw error;
      }
      commitIdentity({
        ...identityRef.current,
        wishlist: saved
          ? [...identityRef.current.wishlist, product]
          : identityRef.current.wishlist.filter((id) => id !== product),
      });
    });
  }
  async function saveInterestDraft(product, saved) {
    const next = { ...savedDraftsRef.current, [product]: saved };
    savedDraftsRef.current = next;
    setSavedDrafts(next);
    await SecureStore.setItemAsync(
      'cartfletch.saved-drafts',
      JSON.stringify({ token: session.current.token, items: next }),
    );
    setMessage('Saved as an offline interest draft.');
  }
  async function syncSavedDrafts() {
    await run(async () => {
      await saveSession(await call('/session'));
      for (const [product, saved] of Object.entries(savedDraftsRef.current)) {
        await call('/wishlist', { product, saved });
        const next = { ...savedDraftsRef.current };
        delete next[product];
        savedDraftsRef.current = next;
        setSavedDrafts(next);
        await SecureStore.setItemAsync(
          'cartfletch.saved-drafts',
          JSON.stringify({ token: session.current.token, items: next }),
        );
      }
      await connect();
      setMessage('Saved finds synchronized.');
    });
  }
  function compareProduct(id) {
    if (compared.includes(id)) setCompared(compared.filter((x) => x !== id));
    else if (compared.length < 3) setCompared([...compared, id]);
    else setMessage('Compare up to three products.');
  }
  const qtyFor = (id) => drafts[id] ?? identity?.cart?.items.find((p) => p.id === id)?.qty ?? 0;
  function navigate(target) {
    setScreen(target);
    setMessage('');
    if (target === 'Notifications') void run(async () => setNotices(await call('/notifications')));
    if (target === 'Preferences') void run(async () => setPreferences(await call('/preferences')));
    if (target === 'Orders') void run(async () => setOrders(await call('/orders')));
    if (target === 'Support') void run(async () => setTickets(await call('/tickets')));
    if (target === 'Operations') void run(async () => setOps(await call('/operations')));
    if (target === 'Shop') void loadCatalog();
  }
  async function checkout() {
    await run(async () => {
      if (Object.keys(draftsRef.current).length)
        throw Error('Confirm your offline drafts before checkout.');
      const code = fields.coupon.trim();
      const cart = await call('/cart?coupon=' + encodeURIComponent(code));
      if (cart.couponError) throw Error(cart.couponError);
      if (cart.revision !== identityRef.current.cart.revision) {
        commitIdentity({ ...identityRef.current, cart });
        setMessage('Updated total. Review it before placing the order.');
        return;
      }
      const snapshot = JSON.stringify([
        cart.items.map((p) => [p.id, p.qty, p.price]),
        cart.total,
        fields.name,
        fields.email,
        fields.address,
        code,
        paymentMethod,
      ]);
      if (checkoutKey.current?.snapshot !== snapshot)
        checkoutKey.current = { snapshot, key: Crypto.randomUUID() };
      if (!checkoutKey.current.sent) {
        checkoutKey.current.hold = await call('/cart/reserve', {
          coupon: code,
          revision: cart.revision,
        });
      }
      checkoutKey.current.sent = true;
      let result;
      try {
        result = await call(
          '/checkout',
          {
            name: fields.name,
            email: fields.email,
            address: fields.address,
            coupon: code,
            total: cart.total,
            revision: cart.revision,
            paymentMethod,
            reservationId: checkoutKey.current.hold.id,
          },
          { 'Idempotency-Key': checkoutKey.current.key },
        );
      } catch (error) {
        if (error.status) {
          checkoutKey.current = null;
        }
        throw error;
      }
      checkoutKey.current = null;
      await saveSession(await call('/session'));
      setOrder(result);
      setScreen('Order');
    });
  }
  async function warehouseScan(action) {
    await run(async () => {
      const payload = {
        action,
        barcode: fields.barcode,
        qty: Number(fields.receiveQty || 1),
        order: fields.scanOrder,
      };
      const snapshot = JSON.stringify(payload);
      if (scanEvent.current?.snapshot !== snapshot)
        scanEvent.current = { snapshot, id: Crypto.randomUUID() };
      await call('/operations/scan', { ...payload, eventId: scanEvent.current.id });
      scanEvent.current = null;
      setOps(await call('/operations'));
      setMessage('Scan recorded.');
    });
  }
  async function login() {
    await run(async () => {
      if (identity?.captcha?.mode && identity.captcha.mode !== 'off')
        throw Error(
          'This installation requires browser human verification. Open the web account page.',
        );
      const result = await call(
        resetMode ? '/password/reset' : registration ? '/register' : '/login',
        { name: fields.name, email: fields.email, password: fields.password, code: fields.code },
      );
      field('password', '');
      field('code', '');
      if (result.challengeId) {
        setAuthChallenge(result);
        setClock(Date.now());
        setMessage(
          result.delivery === 'sandbox'
            ? 'Check the local sandbox mail folder for your code.'
            : 'Check your email for the six-digit code.',
        );
        return;
      }
      await saveSession(result);
      setMessage('Welcome to Cartfletch.');
    });
  }
  async function verifyCode() {
    await run(async () => {
      const reset = authChallenge.purpose === 'reset';
      const result = await call(reset ? '/password/confirm' : '/email/verify', {
        challengeId: authChallenge.challengeId,
        code: fields.code,
        password: fields.password,
      });
      setAuthChallenge(null);
      field('password', '');
      field('code', '');
      setResetMode(false);
      setRegistration(false);
      if (reset) setMessage('Password reset. Sign in with your new password.');
      else {
        await saveSession(result);
        setMessage('Email verified.');
      }
    });
  }
  async function logout() {
    await run(async () => {
      await saveSession(await call('/logout', {}));
      setFields({ name: '', email: '', password: '', address: '', coupon: '' });
      setOrder(null);
      setOrders([]);
      setOps(null);
      setTickets([]);
      setNotices([]);
      setPreferences(null);
      await Notifications.dismissAllNotificationsAsync();
      setScreen('Account');
    });
  }
  const Button = ({ label, onPress, secondary = false, disabled = false }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && s.secondary,
        (pressed || disabled || busy) && s.faded,
      ]}
    >
      <Text style={[s.buttonText, secondary && s.secondaryText]}>{label}</Text>
    </Pressable>
  );

  const Back = ({ target = 'Shop' }) => (
    <Pressable accessibilityRole="button" onPress={() => navigate(target)}>
      <Text style={s.back}>‹ Back to {target.toLowerCase()}</Text>
    </Pressable>
  );
  function productCard({ item: p }) {
    const saved = savedDrafts[p.id] ?? identity?.wishlist?.includes(p.id);
    return (
      <View style={s.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${p.name}`}
          onPress={() => {
            setSelected(p);
            setScreen('Detail');
          }}
        >
          <CatalogImage
            source={{ uri: API + '/images/' + p.image + '.jpg?rev=' + mediaRevision }}
            style={s.productImage}
            contentFit="cover"
            accessibilityLabel={p.name}
          />
          <Text style={s.small}>{p.seller}</Text>
          <Text style={s.productName}>{p.name}</Text>
          <Text style={s.price}>{money(p.price)}</Text>
        </Pressable>
        <View style={s.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={saved ? 'Remove saved product' : 'Save product'}
            onPress={() => toggleSave(p.id)}
            style={s.round}
          >
            <Text style={s.roundText}>{saved ? '♥' : '♡'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add ${p.name} to bag`}
            disabled={p.stock === 0 || busy}
            onPress={() => changeCart(p.id, qtyFor(p.id) + 1)}
            style={s.round}
          >
            <Text style={s.roundText}>+</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: compared.includes(p.id) }}
          onPress={() => compareProduct(p.id)}
        >
          <Text style={s.small}>
            {compared.includes(p.id) ? 'Selected for comparison' : 'Compare'}
          </Text>
        </Pressable>
      </View>
    );
  }
  const filtered = catalog.filter(
    (p) =>
      (category === 'All' || p.category === category) &&
      (!query ||
        `${p.id} ${p.name} ${p.seller} ${p.category} ${p.barcode} ${p.short_code} ${p.description}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const cart = identity?.cart;
  const user = identity?.user;
  const body = () => {
    if (user?.restricted)
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Text style={s.heading}>Account restricted.</Text>
          <Text style={s.paragraph}>{user.restrictionReason}</Text>
          <NativeInput
            styleSet={s}
            palette={palette}
            label="Appeal"
            value={fields.appeal || ''}
            onChangeText={(v) => field('appeal', v)}
            placeholder="Explain your appeal"
            multiline
          />
          <Button
            label="Submit appeal"
            onPress={() =>
              run(async () => {
                await call('/appeals', { message: fields.appeal });
                setMessage('Appeal submitted.');
              })
            }
          />
          <Button label="Sign out" secondary onPress={logout} />
        </ScrollView>
      );
    if (screen === 'Compare')
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Back />
          <Text style={s.heading}>Compare products.</Text>
          {compared.length === 0 && (
            <Text style={s.paragraph}>Choose products in the collection to compare.</Text>
          )}
          {catalog
            .filter((p) => compared.includes(p.id))
            .map((p) => (
              <View style={s.panel} key={p.id}>
                <CatalogImage
                  source={{ uri: API + '/images/' + p.image + '.jpg?rev=' + mediaRevision }}
                  accessibilityLabel={p.name}
                  style={s.productImage}
                  contentFit="cover"
                />
                <Text style={s.productName}>{p.name}</Text>
                <Text style={s.amount}>{money(p.price)}</Text>
                <Text style={s.paragraph}>
                  {p.seller} · {p.stock} available
                </Text>
                {Object.entries(JSON.parse(p.attributes_json || '{}')).map(([k, v]) => (
                  <Text key={k} style={s.small}>
                    {k}: {v}
                  </Text>
                ))}
                <Text style={s.paragraph}>{p.description}</Text>
                <Button
                  label="Remove from comparison"
                  secondary
                  onPress={() => compareProduct(p.id)}
                />
              </View>
            ))}
        </ScrollView>
      );
    if (screen === 'Notifications')
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Back target="Account" />
          <Text style={s.heading}>Notifications.</Text>
          {notices.length === 0 && <Text style={s.paragraph}>No notifications yet.</Text>}
          {notices.map((n) => (
            <View style={s.panel} key={n.id}>
              <Text style={s.productName}>{n.title}</Text>
              <Text style={s.paragraph}>{n.body}</Text>
              {!n.read && (
                <Button
                  label="Mark as read"
                  secondary
                  onPress={() =>
                    run(async () => {
                      await call('/notifications/read', { id: n.id });
                      setNotices(await call('/notifications'));
                    })
                  }
                />
              )}
            </View>
          ))}
        </ScrollView>
      );
    if (screen === 'Preferences' && preferences)
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Back target="Account" />
          <Text style={s.heading}>Preferences.</Text>
          <View style={s.panel}>
            <Text style={s.productName}>Appearance</Text>
            <View style={s.row}>
              {['light', 'dark'].map((t) => (
                <Pressable
                  key={t}
                  accessibilityRole="button"
                  accessibilityState={{ selected: t === theme }}
                  style={[s.filter, t === theme && s.selectedFilter]}
                  onPress={() => {
                    setTheme(t);
                    void AsyncStorage.setItem('cartfletch.theme', t);
                  }}
                >
                  <Text style={t === theme ? s.chosen : s.text}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          {[
            ['personalized', 'Personalized recommendations'],
            ['campaigns', 'Promotions'],
            ['push', 'Device notifications'],
          ].map(([k, label]) => (
            <View style={s.panel} key={k}>
              <Text style={s.productName}>{label}</Text>
              <Switch
                accessibilityLabel={label}
                value={Boolean(preferences[k])}
                onValueChange={(v) => setPreferences({ ...preferences, [k]: v })}
              />
            </View>
          ))}
          <Button label="Save preferences" onPress={savePreferences} />
        </ScrollView>
      );

    if (screen === 'Shop' || screen === 'Saved')
      return (
        <FlatList
          key={screen}
          data={
            screen === 'Saved'
              ? catalog.filter((p) => savedDrafts[p.id] ?? identity?.wishlist?.includes(p.id))
              : filtered
          }
          renderItem={productCard}
          keyExtractor={(p) => p.id}
          numColumns={2}
          columnWrapperStyle={s.columns}
          contentContainerStyle={s.scroll}
          refreshing={busy}
          onRefresh={() =>
            run(async () => {
              await connect();
              await loadCatalog();
            })
          }
          ListHeaderComponent={
            <View>
              <Text style={s.eyebrow}>
                {screen === 'Saved' ? 'YOUR COLLECTION' : 'THE EVERYDAY EDIT'}
              </Text>
              <Text style={s.hero}>
                {screen === 'Saved' ? 'Saved finds.' : 'Find your kind of good.'}
              </Text>
              {compared.length > 0 && (
                <Button
                  secondary
                  label={
                    'Compare ' +
                    compared.length +
                    (compared.length === 1 ? ' product' : ' products')
                  }
                  onPress={() => navigate('Compare')}
                />
              )}
              {screen === 'Saved' && Object.keys(savedDrafts).length > 0 && (
                <Button
                  label="Confirm offline saved finds"
                  onPress={syncSavedDrafts}
                  disabled={offline}
                />
              )}
              {screen === 'Shop' && (
                <>
                  <Text style={s.paragraph}>Thoughtful essentials for everyday life.</Text>
                  <CatalogImage
                    source={{ uri: API + '/images/hero.jpg?rev=' + mediaRevision }}
                    style={s.heroImage}
                    contentFit="cover"
                    accessibilityLabel="Glacier-blue studio product collection"
                  />
                  <View style={s.searchRow}>
                    <TextInput
                      style={[s.input, s.search]}
                      placeholder="Search products or barcode"
                      placeholderTextColor={palette.muted}
                      accessibilityLabel="Search products"
                      value={query}
                      onChangeText={setQuery}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        const result = permission?.granted ? permission : await requestPermission();
                        if (result.granted) {
                          scanLock.current = false;
                          setScanMode('catalog');
                          setScanning(true);
                        } else
                          setMessage('Camera access denied. Enter a barcode in search instead.');
                      }}
                      style={s.scan}
                    >
                      <Text style={s.secondaryText}>Scan</Text>
                    </Pressable>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={s.filters}
                  >
                    {categories.map((c) => (
                      <Pressable
                        key={c}
                        onPress={() => setCategory(c)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: c === category }}
                        style={[s.filter, c === category && s.selectedFilter]}
                      >
                        <Text style={c === category ? s.chosen : s.text}>{c}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              )}
            </View>
          }
          ListEmptyComponent={
            <Text style={s.paragraph}>
              {screen === 'Saved'
                ? 'Save a product to see it here.'
                : 'No products match your search.'}
            </Text>
          }
        />
      );
    if (screen === 'Detail' && selected)
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Back />
          <CatalogImage
            source={{ uri: API + '/images/' + selected.image + '.jpg?rev=' + mediaRevision }}
            style={s.detailImage}
            contentFit="cover"
            accessibilityLabel={selected.name}
          />
          <Text style={s.eyebrow}>
            {selected.seller} · {selected.category}
          </Text>
          <Text style={s.heading}>{selected.name}</Text>
          <Text style={s.amount}>{money(selected.price)}</Text>
          <Text style={s.paragraph}>{selected.description}</Text>
          {Object.entries(JSON.parse(selected.attributes_json || '{}')).map(([k, v]) => (
            <Text key={k} style={s.small}>
              {k}: {v}
            </Text>
          ))}
          {selected.variants?.map((p) => (
            <Button
              key={p.id}
              secondary
              label={p.name}
              onPress={() => run(async () => setSelected(await call('/products/' + p.id)))}
            />
          ))}
          {selected.reviews?.map((r, i) => (
            <View style={s.panel} key={i}>
              <Text style={s.productName}>
                {r.name} · {r.rating}/5{r.is_demo ? ' · Sample review' : ''}
              </Text>
              <Text style={s.paragraph}>{r.body}</Text>
            </View>
          ))}
          <Text style={s.small}>
            {selected.stock ? `${selected.stock} available` : 'Sold out'} · SKU {selected.short_code}
          </Text>
          <Button
            label="Add to bag"
            disabled={!selected.stock}
            onPress={() => changeCart(selected.id, qtyFor(selected.id) + 1)}
          />
          <Button
            secondary
            label={identity?.wishlist?.includes(selected.id) ? 'Remove from saved' : 'Save product'}
            onPress={() => toggleSave(selected.id)}
          />
        </ScrollView>
      );
    if (screen === 'Bag')
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Text style={s.heading}>Your bag.</Text>
          {Object.keys(drafts).length > 0 && (
            <View style={s.panel}>
              <Text style={s.productName}>Offline draft changes</Text>
              {Object.entries(drafts).map(([id, qty]) => (
                <Text key={id} style={s.paragraph}>
                  {catalog.find((p) => p.id === id)?.name || id}: {qty}
                </Text>
              ))}
              <Button label="Confirm draft changes" onPress={syncDrafts} />
            </View>
          )}
          {cart?.items?.length ? (
            cart.items.map((p) => (
              <View key={p.id} style={s.cartRow}>
                <CatalogImage
                  source={{ uri: API + '/images/' + p.image + '.jpg?rev=' + mediaRevision }}
                  style={s.thumb}
                  accessibilityLabel={p.name}
                  contentFit="cover"
                />
                <View style={s.grow}>
                  <Text style={s.productName}>{p.name}</Text>
                  <Text style={s.price}>{money(p.price * p.qty)}</Text>
                  <View style={s.row}>
                    <Pressable
                      style={s.round}
                      onPress={() => changeCart(p.id, qtyFor(p.id) - 1)}
                      accessibilityRole="button"
                      accessibilityLabel="Decrease quantity"
                    >
                      <Text style={s.roundText}>−</Text>
                    </Pressable>
                    <Text style={s.text}>{qtyFor(p.id)}</Text>
                    <Pressable
                      style={s.round}
                      onPress={() => changeCart(p.id, qtyFor(p.id) + 1)}
                      accessibilityRole="button"
                      accessibilityLabel="Increase quantity"
                    >
                      <Text style={s.roundText}>+</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ))
          ) : (
            <Text style={s.paragraph}>Your confirmed bag is empty.</Text>
          )}
          {cart?.items?.length > 0 && (
            <View style={s.panel}>
              <Text style={s.amount}>Total {money(cart.total)}</Text>
              <Text style={s.small}>
                Shipping {money(cart.shipping)} ? Demo tax {money(cart.tax || 0)}
              </Text>
              <Button
                label="Continue to checkout"
                disabled={offline || Object.keys(drafts).length > 0}
                onPress={() => {
                  setFields({
                    ...fields,
                    name: user?.name || fields.name,
                    email: user?.email || fields.email,
                  });
                  navigate('Checkout');
                }}
              />
            </View>
          )}
        </ScrollView>
      );
    if (screen === 'Checkout')
      return (
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Back target="Bag" />
          <Text style={s.heading}>Checkout.</Text>
          <NativeInput
            styleSet={s}
            palette={palette}
            label="Full name"
            value={fields.name}
            onChangeText={(v) => field('name', v)}
            placeholder="Jane Smith"
          />
          <NativeInput
            styleSet={s}
            palette={palette}
            label="Email address"
            value={fields.email}
            onChangeText={(v) => field('email', v)}
            placeholder="you@example.com"
            keyboardType="email-address"
          />
          <NativeInput
            styleSet={s}
            palette={palette}
            label="Shipping address"
            value={fields.address}
            onChangeText={(v) => field('address', v)}
            placeholder="Street, city, postal code and country"
            multiline
          />
          <NativeInput
            styleSet={s}
            palette={palette}
            label="Promo code (optional)"
            value={fields.coupon}
            onChangeText={(v) => field('coupon', v)}
            placeholder="FLETCH10"
          />
          <View style={s.panel}>
            <Text style={s.productName}>Sandbox payment</Text>
            <Text style={s.paragraph}>No real money or card details are collected.</Text>
            <Text style={s.amount}>{money(cart?.total || 0)}</Text>
            <Text style={s.small}>Demo tax {money(cart?.tax || 0)}</Text>
            <Button
              secondary
              label={
                paymentMethod === 'sandbox-card'
                  ? 'Payment: successful card'
                  : 'Payment: declined card'
              }
              onPress={() =>
                setPaymentMethod(
                  paymentMethod === 'sandbox-card' ? 'sandbox-decline' : 'sandbox-card',
                )
              }
            />
          </View>
          <Button label="Place sandbox order" onPress={checkout} disabled={offline} />
        </ScrollView>
      );
    if (screen === 'Orders')
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Back target="Account" />
          <Text style={s.heading}>Your orders.</Text>
          {orders.map((o) => (
            <Pressable
              key={o.id}
              style={s.panel}
              onPress={() =>
                run(async () => {
                  setOrder(await call('/orders/' + o.id));
                  setScreen('Order');
                })
              }
              accessibilityRole="button"
            >
              <Text style={s.productName}>Order {o.id.slice(0, 8).toUpperCase()}</Text>
              <Text style={s.paragraph}>
                {o.status} · {money(o.total)}
              </Text>
            </Pressable>
          ))}
          {!orders.length && <Text style={s.paragraph}>No orders yet.</Text>}
        </ScrollView>
      );
    if (screen === 'Order' && order)
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Back target="Orders" />
          <Text style={s.heading}>Order {order.id.slice(0, 8).toUpperCase()}.</Text>
          <Text style={s.amount}>{money(order.total)}</Text>
          <Text style={s.paragraph}>
            {order.status} · {order.payment}
          </Text>
          {order.items.map((p) => (
            <View style={s.panel} key={p.product}>
              <Text style={s.productName}>{p.name}</Text>
              <Text style={s.paragraph}>
                {p.qty} × {money(p.price)} · {p.status}
              </Text>
              {order.returns?.find((r) => r.product === p.product) ? (
                <Text style={s.small}>
                  Return {order.returns.find((r) => r.product === p.product).status}
                </Text>
              ) : (
                p.status === 'delivered' && (
                  <>
                    <NativeInput
                      styleSet={s}
                      palette={palette}
                      label="Return quantity"
                      value={fields['qty-' + p.product] || '1'}
                      onChangeText={(v) => field('qty-' + p.product, v)}
                      keyboardType="number-pad"
                    />
                    <NativeInput
                      styleSet={s}
                      palette={palette}
                      label="Return reason"
                      value={fields['return-' + p.product] || ''}
                      onChangeText={(v) => field('return-' + p.product, v)}
                      placeholder="Why are you returning this item?"
                    />
                    <Button
                      secondary
                      label="Request return"
                      onPress={() =>
                        run(async () => {
                          await call('/returns', {
                            order: order.id,
                            product: p.product,
                            qty: Number(fields['qty-' + p.product] || 1),
                            reason: fields['return-' + p.product],
                          });
                          setOrder(await call('/orders/' + order.id));
                        })
                      }
                    />
                  </>
                )
              )}
              {p.status === 'delivered' && user && (
                <>
                  <NativeInput
                    styleSet={s}
                    palette={palette}
                    label="Rating (1–5)"
                    value={fields['rating-' + p.product] || '5'}
                    onChangeText={(v) => field('rating-' + p.product, v)}
                    keyboardType="number-pad"
                  />
                  <NativeInput
                    styleSet={s}
                    palette={palette}
                    label="Review"
                    value={fields['review-' + p.product] || ''}
                    onChangeText={(v) => field('review-' + p.product, v)}
                    placeholder="Share your experience"
                    multiline
                  />
                  <Button
                    secondary
                    label="Publish verified review"
                    onPress={() =>
                      run(async () => {
                        await call('/reviews', {
                          product: p.product,
                          rating: Number(fields['rating-' + p.product] || 5),
                          body: fields['review-' + p.product],
                        });
                        setMessage('Review published.');
                      })
                    }
                  />
                </>
              )}
            </View>
          ))}
          {order.shipments?.map((sh) => (
            <View style={s.panel} key={sh.id}>
              <Text style={s.productName}>
                {sh.seller} · {sh.tracking}
              </Text>
              {sh.events.map((e, i) => (
                <Text key={i} style={s.paragraph}>
                  {e.status} · {new Date(e.created).toLocaleString()}
                </Text>
              ))}
            </View>
          ))}
          {order.status === 'confirmed' && (
            <Button
              label="Cancel sandbox order"
              secondary
              onPress={() =>
                Alert.alert('Cancel order?', 'Your stock and sandbox payment will be restored.', [
                  { text: 'Keep order', style: 'cancel' },
                  {
                    text: 'Cancel order',
                    style: 'destructive',
                    onPress: () =>
                      run(async () => setOrder(await call('/orders/cancel', { order: order.id }))),
                  },
                ])
              }
            />
          )}
          {order.disputes?.length ? (
            order.disputes.map((d) => (
              <View key={d.id} style={s.panel}>
                <Text style={s.productName}>Dispute · {d.status}</Text>
                <Text style={s.paragraph}>{d.reason}</Text>
                {d.resolution && <Text style={s.paragraph}>{d.resolution}</Text>}
              </View>
            ))
          ) : (
            <View style={s.panel}>
              <Text style={s.productName}>Order dispute</Text>
              <NativeInput
                styleSet={s}
                palette={palette}
                label="Reason"
                value={fields.dispute || ''}
                onChangeText={(v) => field('dispute', v)}
                placeholder="Describe the issue"
                multiline
              />
              <Button
                secondary
                label="Open dispute"
                onPress={() =>
                  run(async () => {
                    await call('/disputes', { order: order.id, reason: fields.dispute });
                    setOrder(await call('/orders/' + order.id));
                  })
                }
              />
            </View>
          )}
          <Button label="Continue shopping" onPress={() => navigate('Shop')} />
        </ScrollView>
      );
    if (screen === 'Operations' && ops)
      return (
        <ScrollView contentContainerStyle={s.scroll}>
          <Back target="Account" />
          <Text style={s.heading}>Operations.</Text>
          <Text style={s.paragraph}>
            {ops.metrics.products} products · {ops.metrics.units} units · {ops.metrics.orders}{' '}
            orders
          </Text>
          {['admin', 'stock', 'seller', 'staff', 'fulfillment'].includes(user?.role) && (
            <View style={s.panel}>
              <Text style={s.productName}>Barcode operations</Text>
              <NativeInput
                styleSet={s}
                palette={palette}
                label="Barcode"
                value={fields.barcode || ''}
                onChangeText={(v) => field('barcode', v)}
                placeholder="Product barcode"
              />
              <Button
                secondary
                label="Scan barcode"
                onPress={async () => {
                  const p = permission?.granted ? permission : await requestPermission();
                  if (p.granted) {
                    scanLock.current = false;
                    setScanMode('warehouse');
                    setScanning(true);
                  } else setMessage('Enter the barcode manually.');
                }}
              />
              {['admin', 'stock', 'seller'].includes(user?.role) && (
                <>
                  <NativeInput
                    styleSet={s}
                    palette={palette}
                    label="Receive quantity"
                    value={fields.receiveQty || '1'}
                    onChangeText={(v) => field('receiveQty', v)}
                    keyboardType="number-pad"
                  />
                  <Button label="Receive stock" onPress={() => warehouseScan('receive')} />
                </>
              )}
              {['admin', 'seller', 'staff', 'fulfillment'].includes(user?.role) && (
                <>
                  <NativeInput
                    styleSet={s}
                    palette={palette}
                    label="Order ID"
                    value={fields.scanOrder || ''}
                    onChangeText={(v) => field('scanOrder', v)}
                    placeholder="Full order ID"
                  />
                  <Button secondary label="Pick order line" onPress={() => warehouseScan('pick')} />
                  <Button secondary label="Pack order line" onPress={() => warehouseScan('pack')} />
                </>
              )}
            </View>
          )}
          <Text style={s.productName}>Inventory</Text>
          {ops.items
            .filter(
              (p) => !query || `${p.name} ${p.barcode}`.toLowerCase().includes(query.toLowerCase()),
            )
            .map((p) => (
              <View style={s.panel} key={p.id}>
                <Text style={s.productName}>{p.name}</Text>
                <Text style={s.paragraph}>
                  {p.stock} units · {p.barcode}
                </Text>
                {['seller', 'stock', 'admin'].includes(user?.role) && (
                  <Button
                    label="Receive one unit"
                    onPress={() =>
                      run(async () => {
                        await call('/operations/stock', {
                          product: p.id,
                          delta: 1,
                          version: p.version,
                        });
                        setOps(await call('/operations'));
                      })
                    }
                  />
                )}
              </View>
            ))}
          <Text style={s.productName}>Fulfillment</Text>
          {ops.lines.map((l) => {
            const next = {
              confirmed: 'picked',
              picked: 'packed',
              packed: 'shipped',
              shipped: 'delivered',
            }[l.status];
            return (
              <View style={s.panel} key={l.order_id + l.product}>
                <Text style={s.productName}>{l.name}</Text>
                <Text style={s.paragraph}>
                  {l.qty} units · {l.status}
                </Text>
                {next && ['seller', 'staff', 'fulfillment', 'admin'].includes(user?.role) && (
                  <Button
                    label={`Mark ${next}`}
                    onPress={() =>
                      run(async () => {
                        await call('/operations/fulfillment', {
                          order: l.order_id,
                          product: l.product,
                          status: next,
                        });
                        setOps(await call('/operations'));
                      })
                    }
                  />
                )}
              </View>
            );
          })}
          <Button
            label="Open full operations console"
            secondary
            onPress={() => Linking.openURL(API + '/operations')}
          />
        </ScrollView>
      );
    if (screen === 'Support')
      return (
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Back target="Account" />
          <Text style={s.heading}>How can we help?</Text>
          <NativeInput
            styleSet={s}
            palette={palette}
            label="Subject"
            value={fields.subject || ''}
            onChangeText={(v) => field('subject', v)}
            placeholder="How can we help?"
          />
          <NativeInput
            styleSet={s}
            palette={palette}
            label="Message"
            value={fields.message || ''}
            onChangeText={(v) => field('message', v)}
            placeholder="Tell us what happened"
            multiline
          />
          <Button
            label="Send support request"
            onPress={() =>
              run(async () => {
                await call('/tickets', { subject: fields.subject, message: fields.message });
                field('subject', '');
                field('message', '');
                setTickets(await call('/tickets'));
                setMessage('Request sent.');
              })
            }
          />
          {tickets.map((t) => (
            <View key={t.id} style={s.panel}>
              <Text style={s.productName}>{t.subject}</Text>
              <Text style={s.paragraph}>
                {t.status} · {t.message}
              </Text>
              {t.response && <Text style={s.text}>{t.response}</Text>}
            </View>
          ))}
        </ScrollView>
      );
    return (
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <Text style={s.heading}>
          {user
            ? `Hello, ${user.name}.`
            : authChallenge
              ? 'Check your inbox.'
              : resetMode
                ? 'Reset password.'
                : registration
                  ? 'Create account.'
                  : 'Welcome back.'}
        </Text>
        {user ? (
          <>
            <Text style={s.paragraph}>{user.email}</Text>
            <Button label="Your orders" onPress={() => navigate('Orders')} />
            <Button secondary label="Notifications" onPress={() => navigate('Notifications')} />
            <Button secondary label="Preferences" onPress={() => navigate('Preferences')} />
            {user.role !== 'shopper' ? (
              <Button label="Shop operations" onPress={() => navigate('Operations')} />
            ) : (
              <View style={s.panel}>
                <Text style={s.productName}>Become a seller</Text>
                <NativeInput
                  styleSet={s}
                  palette={palette}
                  label="Shop name"
                  value={fields.shop || ''}
                  onChangeText={(v) => field('shop', v)}
                  placeholder="Your shop name"
                />
                <Button
                  label="Create shop"
                  onPress={() =>
                    run(async () => {
                      await call('/seller/apply', { name: fields.shop });
                      await connect();
                      setMessage('Your shop is ready.');
                    })
                  }
                />
              </View>
            )}
            {identity?.invitations?.map((invite) => (
              <View key={invite.id} style={s.panel}>
                <Text style={s.productName}>Workspace invitation</Text>
                <Text style={s.paragraph}>
                  Join {invite.seller} as {invite.role}
                </Text>
                <Button
                  label="Accept invitation"
                  onPress={() =>
                    run(async () => {
                      await call('/invitations/accept', { id: invite.id });
                      await connect();
                    })
                  }
                />
              </View>
            ))}
            <Button label="Sign out" secondary onPress={logout} />
          </>
        ) : authChallenge ? (
          <View style={s.panel}>
            <Text style={s.paragraph}>
              A six-digit code was issued for {fields.email}. It expires in 10 minutes and can be
              used once.
            </Text>
            {authChallenge.delivery === 'sandbox' && (
              <Text style={s.small}>Sandbox delivery: see runtime/mail on the local server.</Text>
            )}
            <NativeInput
              styleSet={s}
              palette={palette}
              label="Verification code"
              value={fields.code}
              onChangeText={(v) => field('code', v.replace(/[^0-9]/g, '').slice(0, 6))}
              placeholder="000000"
              keyboardType="numeric"
            />
            {authChallenge.purpose === 'reset' && (
              <NativeInput
                styleSet={s}
                palette={palette}
                label="New password"
                value={fields.password}
                onChangeText={(v) => field('password', v)}
                placeholder="At least 12 characters"
                secureTextEntry
                strength
              />
            )}
            <Button
              label={authChallenge.purpose === 'reset' ? 'Reset password' : 'Verify email'}
              onPress={verifyCode}
              disabled={clock >= authChallenge.expiresAt}
            />
            <Button
              secondary
              label={
                clock < authChallenge.resendAt
                  ? `Resend in ${Math.ceil((authChallenge.resendAt - clock) / 1000)}s`
                  : 'Resend code'
              }
              disabled={clock < authChallenge.resendAt}
              onPress={() =>
                run(async () => {
                  setAuthChallenge(
                    await call('/email/resend', { challengeId: authChallenge.challengeId }),
                  );
                  field('code', '');
                  setMessage('A fresh code was issued.');
                })
              }
            />
            <Button
              secondary
              label="Back to sign in"
              onPress={() => {
                setAuthChallenge(null);
                setRegistration(false);
                setResetMode(false);
                field('code', '');
              }}
            />
          </View>
        ) : (
          <View style={s.panel}>
            {registration && !resetMode && (
              <NativeInput
                styleSet={s}
                palette={palette}
                label="Full name"
                value={fields.name}
                onChangeText={(v) => field('name', v)}
                placeholder="Jane Smith"
              />
            )}
            <NativeInput
              styleSet={s}
              palette={palette}
              label="Email address"
              value={fields.email}
              onChangeText={(v) => field('email', v)}
              placeholder="you@example.com"
              keyboardType="email-address"
            />
            {!resetMode && (
              <NativeInput
                styleSet={s}
                palette={palette}
                label={registration ? 'New password' : 'Password'}
                value={fields.password}
                onChangeText={(v) => field('password', v)}
                placeholder={registration ? 'At least 12 characters' : 'Your password'}
                secureTextEntry
                strength={registration}
              />
            )}
            {!registration && !resetMode && (
              <NativeInput
                styleSet={s}
                palette={palette}
                label="Authenticator or recovery code (if enabled)"
                value={fields.code}
                onChangeText={(v) => field('code', v)}
                placeholder="Authenticator or recovery code"
              />
            )}
            <Button
              label={resetMode ? 'Send reset code' : registration ? 'Create account' : 'Sign in'}
              onPress={login}
            />
            {!registration && !resetMode && (
              <Button
                label="Forgot password?"
                secondary
                onPress={() => {
                  setResetMode(true);
                  field('password', '');
                }}
              />
            )}
            <Button
              secondary
              label={registration || resetMode ? 'Back to sign in' : 'Create an account'}
              onPress={() => {
                setRegistration(!registration && !resetMode);
                setResetMode(false);
                field('password', '');
              }}
            />
            {!registration && !resetMode && (
              <Button secondary label="View guest orders" onPress={() => navigate('Orders')} />
            )}
            {identity?.captcha?.mode && identity.captcha.mode !== 'off' && (
              <Button
                secondary
                label="Open web account"
                onPress={() => Linking.openURL(API + '/account')}
              />
            )}
          </View>
        )}
        <Button secondary label="Support requests" onPress={() => navigate('Support')} />
      </ScrollView>
    );
  };
  return (
    <SafeAreaView style={s.container}>
      <View style={s.header}>
        <Image source={require('./assets/icon.png')} style={s.logo} contentFit="contain" />
        <Text style={s.brand}>cartfletch.</Text>
        {busy && <ActivityIndicator color={palette.muted} style={s.spinner} />}
      </View>
      {offline && (
        <View style={s.banner}>
          <Text style={s.bannerText}>Offline · confirmed orders need a connection</Text>
        </View>
      )}
      {message !== '' && (
        <View style={s.message}>
          <Text style={s.text} accessibilityLiveRegion="polite">
            {message}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss message"
            onPress={() => setMessage('')}
          >
            <Text style={s.text}>×</Text>
          </Pressable>
        </View>
      )}
      {scanning ? (
        <View style={s.grow}>
          <CameraView
            style={s.camera}
            barcodeScannerSettings={{
              barcodeTypes: ['qr', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39'],
            }}
            onBarcodeScanned={({ data }) => {
              if (scanLock.current) return;
              scanLock.current = true;
              setScanning(false);
              if (scanMode === 'warehouse') {
                field('barcode', String(data).slice(0, 50));
                setScreen('Operations');
                return;
              }
              const match = String(data).match(/(?:\/product\/)([a-z0-9-]+)$/);
              setQuery(match ? match[1] : String(data).slice(0, 120));
              setCategory('All');
              setScreen('Shop');
            }}
          />
          <Button secondary label="Close scanner" onPress={() => setScanning(false)} />
        </View>
      ) : (
        <View style={s.grow}>{body()}</View>
      )}
      <View style={s.navigation}>
        {[
          ['Shop', '⌕'],
          ['Saved', '♡'],
          ['Bag', `▢ ${cart?.count || 0}`],
          ['Account', '○'],
        ].map(([name, symbol]) => (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: screen === name }}
            onPress={() => navigate(name)}
            style={s.navItem}
          >
            <Text style={[s.navSymbol, screen === name && s.navSelected]}>{symbol}</Text>
            <Text style={[s.navLabel, screen === name && s.navSelected]}>{name}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Marketplace />
    </SafeAreaProvider>
  );
}
function styles(c, fontsLoaded) {
  const regular = fontsLoaded ? { fontFamily: 'DMSans' } : {};
  const semibold = fontsLoaded ? { fontFamily: 'DMSansSemibold' } : { fontWeight: '600' };
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bg },
    grow: { flex: 1 },
    header: {
      paddingHorizontal: 18,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderColor: c.line,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    logo: { width: 36, height: 36, borderRadius: 9 },
    brand: { ...semibold, fontSize: 25, letterSpacing: -1.5, color: c.ink },
    spinner: { marginLeft: 'auto' },
    scroll: { padding: 18, paddingBottom: 36, gap: 12 },
    eyebrow: {
      ...semibold,
      fontSize: 11,
      letterSpacing: 2,
      color: c.muted,
      marginTop: 12,
      marginBottom: 8,
    },
    hero: {
      fontSize: 49,
      lineHeight: 51,
      fontFamily: fontsLoaded ? 'InstrumentSerif' : 'serif',
      color: c.ink,
      letterSpacing: -2,
      marginBottom: 12,
    },
    heading: {
      ...semibold,
      fontSize: 36,
      lineHeight: 42,
      color: c.ink,
      letterSpacing: -1.1,
      marginBottom: 10,
    },
    text: { ...regular, color: c.ink, fontSize: 14 },
    paragraph: { ...regular, color: c.muted, fontSize: 15, lineHeight: 23, marginBottom: 10 },
    small: { ...regular, color: c.muted, fontSize: 12, marginTop: 7 },
    price: { ...semibold, color: c.ink, fontSize: 15, marginTop: 4 },
    amount: { ...semibold, color: c.ink, fontSize: 26, marginBottom: 9 },
    productName: { ...semibold, color: c.ink, fontSize: 16, marginTop: 4 },
    row: { flexDirection: 'row', gap: 9, alignItems: 'center', marginTop: 8 },
    columns: { gap: 12 },
    card: { flex: 1, maxWidth: '50%', marginBottom: 18 },
    heroImage: {
      width: '100%',
      aspectRatio: 1.75,
      borderRadius: 17,
      marginBottom: 14,
      backgroundColor: c.line,
    },
    productImage: { width: '100%', aspectRatio: 1, borderRadius: 13, backgroundColor: c.line },
    detailImage: {
      width: '100%',
      aspectRatio: 1,
      borderRadius: 13,
      backgroundColor: c.line,
      marginVertical: 8,
    },
    thumb: { width: 94, height: 94, borderRadius: 8, backgroundColor: c.line },
    cartRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 13,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    round: {
      width: 43,
      height: 43,
      borderRadius: 23,
      borderWidth: 1,
      borderColor: c.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    roundText: { fontSize: 22, color: c.ink },
    button: {
      minHeight: 49,
      borderRadius: 13,
      paddingHorizontal: 20,
      paddingVertical: 13,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.accent,
      borderWidth: 1,
      borderColor: c.line,
      shadowColor: '#163b61',
      shadowOpacity: 0.14,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 3 },
      elevation: 2,
      marginVertical: 5,
    },
    buttonText: { ...semibold, color: '#163b61', fontSize: 15 },
    secondary: { backgroundColor: c.paper, borderWidth: 1, borderColor: c.line },
    secondaryText: { ...semibold, color: c.ink },
    faded: { opacity: 0.65 },
    field: { gap: 6, marginBottom: 7 },
    inputWrap: { position: 'relative', justifyContent: 'center' },
    secureInput: { paddingRight: 68 },
    eyeToggle: { position: 'absolute', right: 6, padding: 11, borderRadius: 8 },
    strengthBox: { gap: 4 },
    strengthTrack: { flexDirection: 'row', gap: 5 },
    strengthBar: { height: 4, borderRadius: 4, flex: 1 },
    label: { ...semibold, fontSize: 13, color: c.ink },
    input: {
      ...regular,
      borderWidth: 1,
      borderColor: c.line,
      backgroundColor: c.paper,
      color: c.ink,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 12,
      fontSize: 15,
      minHeight: 47,
    },
    multiline: { minHeight: 100, textAlignVertical: 'top' },
    searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    search: { flex: 1 },
    scan: {
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 10,
      minHeight: 47,
      justifyContent: 'center',
      paddingHorizontal: 13,
      backgroundColor: c.paper,
    },
    filters: { gap: 8, paddingVertical: 13 },
    filter: {
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: 26,
      padding: 10,
      paddingHorizontal: 15,
    },
    selectedFilter: { backgroundColor: c.ink, borderColor: c.ink },
    chosen: { ...semibold, color: c.bg },
    panel: {
      backgroundColor: c.paper,
      borderWidth: 1,
      borderColor: c.line,
      padding: 16,
      borderRadius: 13,
      gap: 8,
    },
    back: { ...regular, color: c.muted, fontSize: 14, paddingVertical: 10 },
    navigation: {
      borderTopWidth: 1,
      borderColor: c.line,
      backgroundColor: c.paper,
      flexDirection: 'row',
      justifyContent: 'space-around',
      paddingVertical: 8,
    },
    navItem: {
      minWidth: 65,
      minHeight: 55,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
    },
    navSymbol: { color: c.muted, fontSize: 25, fontWeight: '500' },
    navLabel: { ...regular, color: c.muted, fontSize: 11 },
    navSelected: { ...semibold, color: c.ink },
    message: {
      backgroundColor: c.paper,
      padding: 12,
      marginHorizontal: 12,
      marginTop: 8,
      borderColor: c.line,
      borderWidth: 1,
      borderRadius: 9,
      flexDirection: 'row',
      gap: 9,
      justifyContent: 'space-between',
    },
    banner: { backgroundColor: '#fce9b6', padding: 8 },
    bannerText: { ...regular, color: '#594922', fontSize: 12, textAlign: 'center' },
    camera: { flex: 1, borderRadius: 14, overflow: 'hidden' },
  });
}
