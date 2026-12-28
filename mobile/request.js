export async function requestJson(url, options, timeoutMs = 20000) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(Error('Request timed out.'));
      controller.abort();
    }, timeoutMs);
  });
  try {
    const response = await Promise.race([
      fetch(url, { ...options, signal: controller.signal }),
      deadline,
    ]);
    const result = await Promise.race([response.json(), deadline]);
    return { response, result };
  } finally {
    clearTimeout(timer);
  }
}
