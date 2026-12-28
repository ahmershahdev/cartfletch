import { createHash, randomUUID } from 'node:crypto';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  renameSync,
  existsSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createConnection } from 'node:net';
import sharp from 'sharp';
import { Problem, requireThat, str } from './store.js';

export const MAX_MEDIA_BYTES = 3 * 1024 * 1024;
export const mediaMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const formatMime = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const EICAR = 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE';
class UnsafeMedia extends Error {}

// Optional isolated ClamAV daemon. Its socket must be reachable only from the backend.
export async function scanClamAV(bytes, host, port = 3310) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    let response = '';
    const finish = (error, value) => {
      socket.destroy();
      error ? reject(error) : resolve(value);
    };
    socket.setTimeout(10000, () => finish(Error('Scanner timeout')));
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      for (let offset = 0; offset < bytes.length; offset += 32768) {
        const chunk = bytes.subarray(offset, offset + 32768),
          length = Buffer.alloc(4);
        length.writeUInt32BE(chunk.length);
        socket.write(length);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.on('data', (chunk) => {
      response += chunk.toString();
      if (response.length > 4096) return finish(Error('Invalid scanner response'));
      if (response.includes('\0') || response.includes('\n')) {
        if (/ FOUND\b/.test(response)) finish(new UnsafeMedia('Malware signature detected.'));
        else if (/: OK(?:\0|\r?\n)/.test(response)) finish(null, true);
        else finish(Error('Scanner rejected the stream'));
      }
    });
    socket.on('error', () => finish(Error('Scanner unavailable')));
    socket.on('end', () => finish(Error('Scanner returned no verdict')));
  });
}
function signatureMime(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return 'image/png';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
  return null;
}
export async function sanitizeImage(bytes, declaredMime, scanner) {
  if (bytes.includes(Buffer.from(EICAR))) throw new UnsafeMedia('Malware test signature detected.');
  if (!mediaMimeTypes.has(declaredMime) || signatureMime(bytes) !== declaredMime)
    throw new UnsafeMedia('File signature does not match a supported image.');
  if (scanner) await scanner(bytes);
  try {
    const input = sharp(bytes, {
      failOn: 'warning',
      limitInputPixels: 16_000_000,
      animated: false,
    });
    const metadata = await input.metadata();
    if (
      formatMime[metadata.format] !== declaredMime ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > 16_000_000 ||
      (metadata.pages ?? 1) > 1
    )
      throw new UnsafeMedia('Invalid image dimensions, format, or frame count.');
    return await input
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#eef5fc' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } catch (error) {
    if (error instanceof UnsafeMedia) throw error;
    throw new UnsafeMedia('The image is corrupt, incomplete, or unsupported.');
  }
}
export function mediaService(
  store,
  {
    root = process.env.MEDIA_PATH ||
      join(dirname(process.env.DATABASE_PATH || 'runtime/cartfletch.sqlite'), 'media'),
    scanner = process.env.CLAMAV_HOST
      ? (bytes) =>
          scanClamAV(bytes, process.env.CLAMAV_HOST, Number(process.env.CLAMAV_PORT || 3310))
      : null,
  } = {},
) {
  const directory = resolve(root),
    quarantine = join(directory, 'quarantine'),
    approved = join(directory, 'approved');
  mkdirSync(quarantine, { recursive: true, mode: 0o700 });
  mkdirSync(approved, { recursive: true, mode: 0o700 });
  let processing = false;
  const inputFile = (id) => join(quarantine, id + '.bin');
  const outputFile = (id) => join(approved, id + '.jpg');
  function receive(s, bytes, mime, filename, sellerOverride) {
    const seller =
      s.role === 'admin' ? str(sellerOverride || s.seller || 'Platform', 'seller', 60) : s.seller;
    requireThat(
      mediaMimeTypes.has(mime) && bytes.length > 0 && bytes.length <= MAX_MEDIA_BYTES,
      400,
      'Upload a JPEG, PNG or WebP image of at most 3 MB.',
    );
    const number = store.get(
      'SELECT count(*) AS n FROM media_uploads WHERE seller=? AND created>?',
      seller,
      Date.now() - 3600000,
    ).n;
    requireThat(number < 20, 429, 'Image upload quota reached. Wait before uploading again.');
    const total = store.get('SELECT count(*) AS n FROM media_uploads WHERE seller=?', seller).n;
    requireThat(total < 300, 409, 'Seller image storage limit reached.');
    const name =
      basename(str(filename || 'product-image', 'filename', 180))
        .replace(/[\x00-\x1f\x7f]/g, '')
        .slice(0, 120) || 'product-image';
    const id = 'upload-' + randomUUID();
    writeFileSync(inputFile(id), bytes, { flag: 'wx', mode: 0o600 });
    try {
      store.run(
        'INSERT INTO media_uploads(id,seller,filename,bytes,mime,created,updated) VALUES(?,?,?,?,?,?,?)',
        id,
        seller,
        name,
        bytes.length,
        mime,
        Date.now(),
        Date.now(),
      );
      store.audit(s.user_id, 'media-quarantine', id);
    } catch (error) {
      unlinkSync(inputFile(id));
      throw error;
    }
    return { id, status: 'queued' };
  }
  function list(s) {
    const seller = s.role === 'admin' ? '' : s.seller;
    return store.all(
      "SELECT id,seller,filename,bytes,mime,status,reason,created,updated FROM media_uploads WHERE seller NOT LIKE '@avatar/%' AND (?='' OR seller=?) ORDER BY created DESC LIMIT 150",
      seller,
      seller,
    );
  }
  function isApproved(seller, id) {
    if(seller?.startsWith('@avatar/'))return false;
    return Boolean(
      /^upload-[a-f0-9-]{36}$/.test(id) &&
        store.get(
          "SELECT id FROM media_uploads WHERE id=? AND seller=? AND status='approved'",
          id,
          seller,
        ) &&
        existsSync(outputFile(id)),
    );
  }
  function retry(s, id) {
    requireThat(/^upload-[a-f0-9-]{36}$/.test(id), 400, 'Invalid image identifier.');
    const row = store.get("SELECT * FROM media_uploads WHERE id=? AND status='failed'", id);
    requireThat(
      row && ((s.role === 'admin' && !row.seller.startsWith('@avatar/')) || row.seller === s.seller),
      404,
      'Quarantined image not found.',
    );
    requireThat(
      store.run(
        "UPDATE media_uploads SET status='queued',reason=NULL,updated=? WHERE id=? AND status='failed'",
        Date.now(),
        id,
      ).changes === 1,
      409,
      'Image is already queued.',
    );
    return { queued: true };
  }
  function readPublic(id) {
    if (!/^upload-[a-f0-9-]{36}$/.test(id)) return null;
    const allowed = store.get(
      "SELECT m.id,m.content_hash FROM media_uploads m JOIN products p ON p.image=m.id WHERE m.id=? AND m.status='approved' AND p.active=1 LIMIT 1",
      id,
    );
    return allowed ? verifiedFile(allowed) : null;
  }
  function verifiedFile(row) {
    if (!existsSync(outputFile(row.id))) return null;
    const bytes = readFileSync(outputFile(row.id));
    return createHash('sha256').update(bytes).digest('hex') === row.content_hash ? bytes : null;
  }
  function readPrivate(s, id) {
    const row = store.get("SELECT * FROM media_uploads WHERE id=? AND status='approved'", id);
    requireThat(
      row && ((s.role === 'admin' && !row.seller.startsWith('@avatar/')) || row.seller === s.seller),
      404,
      'Approved image not found.',
    );
    const bytes = verifiedFile(row);
    requireThat(bytes, 404, 'Approved image is unavailable.');
    return bytes;
  }
  store.run("UPDATE media_uploads SET status='queued' WHERE status='scanning'");
  async function processNext() {
    if (processing) return false;
    const row = store.get(
      "SELECT * FROM media_uploads WHERE status='queued' ORDER BY created,rowid LIMIT 1",
    );
    if (!row) return false;
    processing = true;
    store.run(
      "UPDATE media_uploads SET status='scanning',updated=? WHERE id=?",
      Date.now(),
      row.id,
    );
    try {
      const bytes = readFileSync(inputFile(row.id));
      requireThat(
        bytes.length === row.bytes && bytes.length <= MAX_MEDIA_BYTES,
        400,
        'Quarantine file changed.',
      );
      const clean = await sanitizeImage(bytes, row.mime, scanner);
      const output = outputFile(row.id),
        temporary = output + '.tmp';
      writeFileSync(temporary, clean, { mode: 0o600 });
      renameSync(temporary, output);
      store.run(
        "UPDATE media_uploads SET status='approved',reason=NULL,content_hash=?,updated=? WHERE id=?",
        createHash('sha256').update(clean).digest('hex'),
        Date.now(),
        row.id,
      );
      unlinkSync(inputFile(row.id));
      store.audit(null, 'media-approved', row.id);
      return true;
    } catch (error) {
      const unsafe = error instanceof UnsafeMedia;
      store.run(
        'UPDATE media_uploads SET status=?,reason=?,updated=? WHERE id=?',
        unsafe ? 'rejected' : 'failed',
        unsafe ? error.message : 'Image inspection failed. File remains in quarantine.',
        Date.now(),
        row.id,
      );
      store.audit(null, unsafe ? 'media-rejected' : 'media-scan-failed', row.id);
      return false;
    } finally {
      processing = false;
    }
  }
  function cleanup(now = Date.now()) {
    for (const row of store.all(
      "SELECT id FROM media_uploads WHERE status IN ('rejected','failed') AND updated<?",
      now - 7 * 86400000,
    )) {
      try {
        unlinkSync(inputFile(row.id));
      } catch (error) {
        if (error.code !== 'ENOENT') continue;
      }
      store.run('DELETE FROM media_uploads WHERE id=?', row.id);
    }
  }
  return { receive, list, isApproved, retry, readPublic, readPrivate, processNext, cleanup };
}
