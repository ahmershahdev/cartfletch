export function restoreDraft(raw, token, type) {
  if (!raw || !token) return {};
  let draft;
  try {
    draft = JSON.parse(raw);
  } catch {
    return {};
  }
  if (draft?.token !== token || !draft.items || typeof draft.items !== 'object' || Array.isArray(draft.items))
    return {};
  const entries = Object.entries(draft.items);
  const valid = entries.every(([product, value]) =>
    /^[a-z0-9-]+$/.test(product) &&
    (type === 'cart'
      ? Number.isInteger(value) && value >= 0 && value <= 99
      : typeof value === 'boolean'),
  );
  return valid ? draft.items : {};
}

export function parseLink(url, origin) {
  if (typeof url !== 'string') return null;
  const scheme = 'cartfletch://';
  const native = url.startsWith(scheme);
  if (!native && (!origin || !url.startsWith(origin + '/'))) return null;
  const path = url.slice(native ? scheme.length : origin.length + 1);
  const product = /^product\/([a-z0-9-]+)$/.exec(path);
  if (product) return { product: product[1] };
  const route = native ? 'order/' : 'orders/';
  if (!path.startsWith(route)) return null;
  const order = path.slice(route.length);
  return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(order) ? { order } : null;
}
