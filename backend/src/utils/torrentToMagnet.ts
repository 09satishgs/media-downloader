import crypto from 'node:crypto';
import { HttpError } from './errors';

interface DecodeResult {
  value: unknown;
  nextIndex: number;
  infoSlice?: Buffer;
}

function decodeBencode(buf: Buffer, start = 0): DecodeResult {
  if (start >= buf.length) {
    throw new Error('Unexpected end of bencode buffer');
  }

  const ch = buf[start];

  // Integer: i<number>e
  if (ch === 0x69) {
    const end = buf.indexOf(0x65, start + 1);
    if (end === -1) throw new Error('Unterminated bencode integer');
    const num = Number(buf.subarray(start + 1, end).toString('ascii'));
    return { value: num, nextIndex: end + 1 };
  }

  // List: l<items>e
  if (ch === 0x6c) {
    const list: unknown[] = [];
    let idx = start + 1;
    let infoSlice: Buffer | undefined;
    while (idx < buf.length && buf[idx] !== 0x65) {
      const res = decodeBencode(buf, idx);
      list.push(res.value);
      if (res.infoSlice) infoSlice = res.infoSlice;
      idx = res.nextIndex;
    }
    if (idx >= buf.length) throw new Error('Unterminated bencode list');
    return { value: list, nextIndex: idx + 1, infoSlice };
  }

  // Dictionary: d<key><value>...e
  if (ch === 0x64) {
    const dict: Record<string, unknown> = {};
    let idx = start + 1;
    let infoSlice: Buffer | undefined;
    while (idx < buf.length && buf[idx] !== 0x65) {
      const keyRes = decodeBencode(buf, idx);
      if (!Buffer.isBuffer(keyRes.value)) {
        throw new Error('Bencode dictionary key must be a byte string');
      }
      const key = keyRes.value.toString('utf8');
      const valStart = keyRes.nextIndex;
      const valRes = decodeBencode(buf, valStart);
      dict[key] = valRes.value;
      if (key === 'info') {
        infoSlice = buf.subarray(valStart, valRes.nextIndex);
      } else if (valRes.infoSlice) {
        infoSlice = valRes.infoSlice;
      }
      idx = valRes.nextIndex;
    }
    if (idx >= buf.length) throw new Error('Unterminated bencode dictionary');
    return { value: dict, nextIndex: idx + 1, infoSlice };
  }

  // Byte string: <length>:<bytes>
  if (ch >= 0x30 && ch <= 0x39) {
    const colon = buf.indexOf(0x3a, start);
    if (colon === -1) throw new Error('Invalid bencode byte string');
    const len = Number(buf.subarray(start, colon).toString('ascii'));
    if (!Number.isFinite(len) || len < 0) {
      throw new Error('Invalid bencode string length');
    }
    const valStart = colon + 1;
    const valEnd = valStart + len;
    if (valEnd > buf.length) throw new Error('Truncated bencode byte string');
    return { value: buf.subarray(valStart, valEnd), nextIndex: valEnd };
  }

  throw new Error(`Invalid bencode token at offset ${start}`);
}

/**
 * Converts a raw `.torrent` file buffer into a `magnet:?` URI by computing
 * the SHA-1 info_hash of the raw bencoded `info` dictionary.
 */
export function torrentBufferToMagnet(buffer: Buffer, fallbackTitle?: string): string {
  let decoded: DecodeResult;
  try {
    decoded = decodeBencode(buffer, 0);
  } catch (err) {
    throw new HttpError(
      422,
      'INVALID_TORRENT_FILE',
      `Failed to parse .torrent file: ${err instanceof Error ? err.message : 'Invalid bencode'}`,
    );
  }

  if (!decoded.infoSlice || typeof decoded.value !== 'object' || decoded.value === null) {
    throw new HttpError(422, 'INVALID_TORRENT_FILE', 'Missing "info" dictionary in .torrent file');
  }

  const root = decoded.value as Record<string, unknown>;
  const info = (root.info ?? {}) as Record<string, unknown>;
  const infoHash = crypto.createHash('sha1').update(decoded.infoSlice).digest('hex');

  const params = new URLSearchParams();
  params.set('xt', `urn:btih:${infoHash}`);

  const rawName = Buffer.isBuffer(info.name) ? info.name.toString('utf8') : fallbackTitle;
  if (rawName) {
    params.set('dn', rawName);
  }

  const trackers = new Set<string>();
  if (Buffer.isBuffer(root.announce)) {
    trackers.add(root.announce.toString('utf8'));
  }
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) {
        for (const tr of tier) {
          if (Buffer.isBuffer(tr)) {
            trackers.add(tr.toString('utf8'));
          }
        }
      }
    }
  }

  for (const tr of trackers) {
    if (tr) {
      params.append('tr', tr);
    }
  }

  return `magnet:?${params.toString()}`;
}
