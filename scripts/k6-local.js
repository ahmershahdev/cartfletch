import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate } from 'k6/metrics';
const rateLimited = new Rate('rate_limited');
const unexpected = new Rate('unexpected_response');
const endpoint = __ENV.BASE_URL || 'http://host.docker.internal:3200';
const mode = __ENV.MODE || 'load';
const profiles = {
  load: {
    stages: [
      { duration: '15s', target: 5 },
      { duration: '30s', target: 5 },
      { duration: '15s', target: 10 },
      { duration: '30s', target: 10 },
      { duration: '10s', target: 0 },
    ],
  },
  stress: {
    stages: [
      { duration: '10s', target: 10 },
      { duration: '15s', target: 30 },
      { duration: '20s', target: 60 },
      { duration: '10s', target: 0 },
    ],
  },
  spike: {
    stages: [
      { duration: '5s', target: 2 },
      { duration: '5s', target: 50 },
      { duration: '15s', target: 50 },
      { duration: '5s', target: 2 },
      { duration: '10s', target: 0 },
    ],
  },
  soak: { vus: 2, duration: '2m' },
};
export const options = {
  ...profiles[mode],
  thresholds: {
    unexpected_response: ['rate==0'],
    http_req_duration: ['p(95)<1500'],
    ...(mode === 'load' || mode === 'soak' ? { rate_limited: ['rate<0.05'] } : {}),
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};
export default function () {
  const paths = [
    '/api/catalog',
    '/api/products/studio-headphones',
    '/api/health',
    '/shop?category=Living',
  ];
  const response = http.get(endpoint + paths[(__VU + __ITER) % paths.length], { timeout: '5s' });
  const allowed = [200, 429].includes(response.status);
  check(response, { 'expected HTTP status': () => allowed });
  rateLimited.add(response.status === 429);
  unexpected.add(!allowed);
  sleep(mode === 'load' ? 3 : mode === 'soak' ? 2 : 0.3);
}
