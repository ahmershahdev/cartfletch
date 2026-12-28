import { requestJson } from '../request';

const originalFetch = global.fetch;
const url = 'https://shop.example.test/api/catalog';

beforeEach(() => {
  jest.useFakeTimers();
  global.fetch = jest.fn();
});

afterEach(() => {
  jest.useRealTimers();
  global.fetch = originalFetch;
});

test.each(['headers', 'body'])('a stalled response aborts while waiting for %s', async (phase) => {
  const pending = new Promise(() => {});
  global.fetch.mockReturnValue(phase === 'headers' ? pending : Promise.resolve({ json: () => pending }));
  const request = requestJson(url, { method: 'GET' });
  const failure = expect(request).rejects.toThrow('Request timed out.');
  await jest.advanceTimersByTimeAsync(20000);
  await failure;
  expect(global.fetch.mock.calls[0][1].signal.aborted).toBe(true);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test('a completed request clears its deadline and preserves API errors', async () => {
  const result = { error: 'Refresh your bag.' };
  const response = { ok: false, status: 409, json: async () => result };
  global.fetch.mockResolvedValue(response);
  await expect(requestJson(url, { method: 'POST' })).resolves.toEqual({ response, result });
  expect(jest.getTimerCount()).toBe(0);
});
