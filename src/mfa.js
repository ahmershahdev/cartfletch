import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function createSecret() {
  let buffer = 0,
    bits = 0,
    secret = '';
  for (const byte of randomBytes(20)) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      secret += alphabet[(buffer >> bits) & 31];
    }
  }
  return secret;
}
function decode(secret) {
  let buffer = 0,
    bits = 0;
  const bytes = [];
  for (const char of secret) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  return Buffer.from(bytes);
}
export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, '0');
}
export function matchCode(secret, input, now = Date.now()) {
  if (typeof input !== 'string' || !/^\d{6}$/.test(input)) return null;
  const current = Math.floor(now / 30000);
  for (const step of [current, current - 1, current + 1])
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(input))) return step;
  return null;
}
