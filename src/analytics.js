import { requireThat } from './store.js';

const day = 86400000;
const timestamp = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

// All monetary amounts are cents. Attribute refunds to the original purchase period.
export function salesReport(store, range, now = Date.now()) {
  requireThat(['7', '14', '30', '90'].includes(range), 400, 'Choose a reporting period.');
  const days = Number(range);
  const end = (Math.floor(now / day) + 1) * day;
  const start = end - days * day;
  const bounds = [timestamp(start), timestamp(end)];
  const totals = store.all(
    `
    SELECT created >= ? AS current, count(*) AS orders,
      sum(total - coalesce((SELECT sum(amount) FROM refunds WHERE order_id=o.id),0)) AS sales,
      sum((SELECT sum(qty) FROM order_lines WHERE order_id=o.id)) AS units,
      min(created) AS first, max(created) AS last
    FROM orders o WHERE created >= ? AND created < ? AND status!='canceled'
    GROUP BY 1`,
    bounds[0],
    timestamp(start - days * day),
    bounds[1],
  );
  const current = totals.find((row) => row.current);
  const previous = totals.find((row) => !row.current);
  let step = day;
  let origin = start;
  let count = days;
  // Short bursts (including local seed runs) need a finer scale than daily totals.
  if (current && current.orders > 1 && current.first.slice(0, 10) === current.last.slice(0, 10)) {
    const first = Date.parse(current.first.replace(' ', 'T') + 'Z');
    const last = Date.parse(current.last.replace(' ', 'T') + 'Z');
    step = [1000, 60000, 3600000].find((size) => last - first < size * 60);
    origin = Math.floor(first / step) * step;
    count = Math.floor((last - origin) / step) + 1;
  }
  const series = Array.from({ length: count }, (_, i) => ({
    time: origin + i * step,
    sales: 0,
    orders: 0,
    units: 0,
  }));
  const points = store.all(
    `
    SELECT CAST((unixepoch(created)-?)/? AS INTEGER) AS bucket, count(*) AS orders,
      sum(total - coalesce((SELECT sum(amount) FROM refunds WHERE order_id=o.id),0)) AS sales,
      sum((SELECT sum(qty) FROM order_lines WHERE order_id=o.id)) AS units
    FROM orders o WHERE created >= ? AND created < ? AND status!='canceled' GROUP BY 1`,
    origin / 1000,
    step / 1000,
    ...bounds,
  );
  for (const { bucket, ...values } of points) Object.assign(series[bucket], values);

  const sold = `FROM orders o JOIN order_lines l ON l.order_id=o.id
    JOIN products p ON p.id=l.product
    WHERE o.created >= ? AND o.created < ? AND o.status!='canceled'`;
  const categories = store.all(
    `SELECT p.category, sum(l.qty) AS units ${sold}
    GROUP BY p.category ORDER BY units DESC, p.category`,
    ...bounds,
  );
  const products = store.all(
    `SELECT p.name, p.image, p.category, sum(l.qty) AS units,
    sum(l.price*l.qty-l.discount) AS amount ${sold}
    GROUP BY p.id ORDER BY units DESC, amount DESC, p.id LIMIT 6`,
    ...bounds,
  );
  const orders = store.all(
    `SELECT substr(id,1,8) AS code, status, total, created FROM orders
    WHERE created >= ? AND created < ? ORDER BY created DESC, rowid DESC LIMIT 8`,
    ...bounds,
  );
  return { days, start, end, step, series, previous, categories, products, orders };
}
