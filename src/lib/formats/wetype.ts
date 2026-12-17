import { unzipSync, zipSync } from 'fflate';
import { createEntry, type DictEntry } from '../core/types.ts';
import { startsWithBytes } from './binary.ts';
import { computeSectionStats, type DictDocument, type FormatPlugin } from './types.ts';

export type WeTypeVariant = 'windows' | 'macos';

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const LEVELDB_TABLE_MAGIC = 0xdb4775248b80fb57n;
const LEVELDB_FOOTER_SIZE = 48;
const LEVELDB_BLOCK_TRAILER_SIZE = 5;
const WAL_BLOCK_SIZE = 32768;
const WAL_TYPE_FULL = 1;
const WAL_TYPE_FIRST = 2;
const WAL_TYPE_MIDDLE = 3;
const WAL_TYPE_LAST = 4;

const VALUE_SHIFT = 6;
const UDP_PREFIX = '!u_d_v_p!';
const V2U_PREFIX = '!v2u!';
const EN_FE_PREFIX = '!en_fe!';
const FOOTER_MAGIC = new Uint8Array([0xfa, 0xfa, 0xfa, 0x54, 0x9f, 0x54, 0x9f]);
const MINIMAL_BODY_LENGTH = 40;
const INDEX_PAYLOAD_LENGTH = 65;
const SEPARATOR_BYTE = 0x01;
const WINDOWS_TAIL_LENGTH = 7;

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER_STRICT = new TextDecoder('utf-8', { fatal: true });

// ===== CRC32C (Castagnoli) + LevelDB Log Mask =====

const CRC32C_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0x82f63b78 : 0);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32c(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32C_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function maskLevelDbCrc(crc: number): number {
  return ((((crc >>> 15) | (crc << 17)) >>> 0) + 0xa282ead8) >>> 0;
}

// ===== Byte Helpers =====

function bytesToLatin1(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return out;
}

function latin1ToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function readVarint32(data: Uint8Array, state: { pos: number }): number {
  let result = 0;
  let shift = 0;
  while (state.pos < data.length) {
    const b = data[state.pos++]!;
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) return result >>> 0;
    shift += 7;
    if (shift > 35) break;
  }
  throw new Error('LevelDB varint 解析越界');
}

function readVarint64(data: Uint8Array, state: { pos: number }): bigint {
  let result = 0n;
  let shift = 0n;
  while (state.pos < data.length) {
    const b = data[state.pos++]!;
    result |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) return result;
    shift += 7n;
    if (shift > 70n) break;
  }
  throw new Error('LevelDB varint64 解析越界');
}

function writeVarint(out: number[], value: number | bigint): void {
  let v = typeof value === 'bigint' ? value : BigInt(value >>> 0);
  while (v >= 0x80n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
}

function readU16LE(data: Uint8Array, offset: number): number {
  return data[offset]! | (data[offset + 1]! << 8);
}

function readU32LE(data: Uint8Array, offset: number): number {
  return (
    (data[offset]! |
      (data[offset + 1]! << 8) |
      (data[offset + 2]! << 16) |
      (data[offset + 3]! << 24)) >>>
    0
  );
}

function readU64LE(data: Uint8Array, offset: number): bigint {
  const lo = BigInt(readU32LE(data, offset));
  const hi = BigInt(readU32LE(data, offset + 4));
  return lo | (hi << 32n);
}

function writeU16LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
}

function writeU32LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff;
  buf[offset + 1] = (val >>> 8) & 0xff;
  buf[offset + 2] = (val >>> 16) & 0xff;
  buf[offset + 3] = (val >>> 24) & 0xff;
}

function writeU64LE(buf: Uint8Array, offset: number, val: bigint): void {
  writeU32LE(buf, offset, Number(val & 0xffffffffn));
  writeU32LE(buf, offset + 4, Number((val >> 32n) & 0xffffffffn));
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

// ===== Pure-TS Snappy Decompress =====

export function snappyDecompress(data: Uint8Array): Uint8Array {
  if (data.length === 0) return new Uint8Array(0);
  const state = { pos: 0 };
  const targetLen = readVarint32(data, state);
  const output = new Uint8Array(targetLen);
  let outPos = 0;

  while (state.pos < data.length) {
    const tag = data[state.pos++]!;
    const kind = tag & 0x03;
    if (kind === 0) {
      let len = tag >>> 2;
      if (len < 60) {
        len += 1;
      } else {
        const extra = len - 59;
        let v = 0;
        for (let i = 0; i < extra; i++) {
          v |= (data[state.pos++] ?? 0) << (8 * i);
        }
        len = v + 1;
      }
      if (state.pos + len > data.length || outPos + len > targetLen) {
        throw new Error('Snappy literal 长度越界');
      }
      output.set(data.subarray(state.pos, state.pos + len), outPos);
      state.pos += len;
      outPos += len;
    } else {
      let len = 0;
      let offset = 0;
      if (kind === 1) {
        len = ((tag >>> 2) & 0x07) + 4;
        offset = ((tag >>> 5) << 8) | (data[state.pos++] ?? 0);
      } else if (kind === 2) {
        len = (tag >>> 2) + 1;
        offset = readU16LE(data, state.pos);
        state.pos += 2;
      } else {
        len = (tag >>> 2) + 1;
        offset = readU32LE(data, state.pos);
        state.pos += 4;
      }
      if (offset <= 0 || outPos - offset < 0 || outPos + len > targetLen) {
        throw new Error('Snappy 回溯复制越界');
      }
      const start = outPos - offset;
      for (let i = 0; i < len; i++) {
        output[outPos++] = output[start + i]!;
      }
    }
  }

  if (outPos !== targetLen) {
    throw new Error(`Snappy 解压长度不匹配：${outPos} != ${targetLen}`);
  }
  return output;
}

// ===== LevelDB Reader (SSTable + WAL) =====

interface LevelDbRecord {
  key: Uint8Array;
  seq: bigint;
  type: number;
  value: Uint8Array;
}

function readLevelDbBlock(table: Uint8Array, offset: number, size: number): Uint8Array {
  if (offset < 0 || offset + size + LEVELDB_BLOCK_TRAILER_SIZE > table.length) {
    throw new Error('LevelDB 数据块偏移越界');
  }
  const content = table.subarray(offset, offset + size);
  const compressionType = table[offset + size]!;
  if (compressionType === 0) return content;
  if (compressionType === 1) return snappyDecompress(content);
  throw new Error(`不支持的 LevelDB 块压缩类型：${compressionType}`);
}

function parseLevelDbBlock(content: Uint8Array): Array<{ key: Uint8Array; value: Uint8Array }> {
  if (content.length < 4) return [];
  const restartCount = readU32LE(content, content.length - 4);
  const end = content.length - 4 - restartCount * 4;
  const state = { pos: 0 };
  let prevKey = new Uint8Array(0);
  const rows: Array<{ key: Uint8Array; value: Uint8Array }> = [];

  while (state.pos < end) {
    const shared = readVarint32(content, state);
    const nonShared = readVarint32(content, state);
    const valueLen = readVarint32(content, state);
    if (shared > prevKey.length || state.pos + nonShared + valueLen > end) break;

    const nextKey = new Uint8Array(shared + nonShared);
    nextKey.set(prevKey.subarray(0, shared), 0);
    nextKey.set(content.subarray(state.pos, state.pos + nonShared), shared);
    state.pos += nonShared;
    prevKey = nextKey;

    const value = content.slice(state.pos, state.pos + valueLen);
    state.pos += valueLen;
    rows.push({ key: nextKey, value });
  }
  return rows;
}

function readLevelDbTable(table: Uint8Array): LevelDbRecord[] {
  if (table.length < LEVELDB_FOOTER_SIZE) return [];
  const footerStart = table.length - LEVELDB_FOOTER_SIZE;
  const footer = table.subarray(footerStart);
  const magic = readU64LE(footer, LEVELDB_FOOTER_SIZE - 8);
  if (magic !== LEVELDB_TABLE_MAGIC) return [];

  const state = { pos: 0 };
  readVarint64(footer, state); // metaindex offset
  readVarint64(footer, state); // metaindex size
  const indexOffset = Number(readVarint64(footer, state));
  const indexSize = Number(readVarint64(footer, state));

  const indexBlock = readLevelDbBlock(table, indexOffset, indexSize);
  const out: LevelDbRecord[] = [];
  for (const idxRow of parseLevelDbBlock(indexBlock)) {
    const handleState = { pos: 0 };
    const blockOffset = Number(readVarint64(idxRow.value, handleState));
    const blockSize = Number(readVarint64(idxRow.value, handleState));
    const dataBlock = readLevelDbBlock(table, blockOffset, blockSize);
    for (const row of parseLevelDbBlock(dataBlock)) {
      if (row.key.length < 8) continue;
      const tag = readU64LE(row.key, row.key.length - 8);
      out.push({
        key: row.key.subarray(0, row.key.length - 8),
        seq: tag >> 8n,
        type: Number(tag & 0xffn),
        value: row.value,
      });
    }
  }
  return out;
}

function parseWriteBatch(payload: Uint8Array): LevelDbRecord[] {
  if (payload.length < 12) return [];
  let seq = readU64LE(payload, 0);
  const count = readU32LE(payload, 8);
  const state = { pos: 12 };
  const out: LevelDbRecord[] = [];

  for (let i = 0; i < count && state.pos < payload.length; i++) {
    const tag = payload[state.pos++]!;
    const keyLen = readVarint32(payload, state);
    if (state.pos + keyLen > payload.length) break;
    const key = payload.slice(state.pos, state.pos + keyLen);
    state.pos += keyLen;

    if (tag === 1) {
      const valLen = readVarint32(payload, state);
      if (state.pos + valLen > payload.length) break;
      const value = payload.slice(state.pos, state.pos + valLen);
      state.pos += valLen;
      out.push({ key, seq, type: 1, value });
    } else if (tag === 0) {
      out.push({ key, seq, type: 0, value: new Uint8Array(0) });
    } else {
      break;
    }
    seq += 1n;
  }
  return out;
}

function readLevelDbLog(data: Uint8Array): LevelDbRecord[] {
  const out: LevelDbRecord[] = [];
  let pending: Uint8Array = new Uint8Array(0);
  let pos = 0;

  while (pos < data.length) {
    const blockLeft = WAL_BLOCK_SIZE - (pos % WAL_BLOCK_SIZE);
    if (blockLeft < 7) {
      pos += blockLeft;
      continue;
    }
    if (pos + 7 > data.length) break;

    const length = readU16LE(data, pos + 4);
    const recordType = data[pos + 6]!;
    pos += 7;

    if (length === 0 && recordType === 0) {
      pos += blockLeft - 7;
      continue;
    }
    if (pos + length > data.length) break;

    const payload = data.subarray(pos, pos + length);
    pos += length;

    if (recordType === WAL_TYPE_FULL) {
      out.push(...parseWriteBatch(payload));
      pending = new Uint8Array(0);
    } else if (recordType === WAL_TYPE_FIRST) {
      pending = payload.slice();
    } else if (recordType === WAL_TYPE_MIDDLE) {
      pending = concatBytes(pending, payload);
    } else if (recordType === WAL_TYPE_LAST) {
      out.push(...parseWriteBatch(concatBytes(pending, payload)));
      pending = new Uint8Array(0);
    }
  }
  return out;
}

function readLevelDbDirectory(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
  const latest = new Map<string, { seq: bigint; type: number; value: Uint8Array }>();
  const names = [...files.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  for (const name of names) {
    const lower = name.toLowerCase();
    if (!lower.endsWith('.ldb') && !lower.endsWith('.sst')) continue;
    for (const rec of readLevelDbTable(files.get(name)!)) {
      const k = bytesToLatin1(rec.key);
      const cur = latest.get(k);
      if (!cur || rec.seq > cur.seq) {
        latest.set(k, { seq: rec.seq, type: rec.type, value: rec.value });
      }
    }
  }

  for (const name of names) {
    if (!name.toLowerCase().endsWith('.log')) continue;
    for (const rec of readLevelDbLog(files.get(name)!)) {
      const k = bytesToLatin1(rec.key);
      const cur = latest.get(k);
      if (!cur || rec.seq >= cur.seq) {
        latest.set(k, { seq: rec.seq, type: rec.type, value: rec.value });
      }
    }
  }

  const live = new Map<string, Uint8Array>();
  for (const [k, entry] of latest) {
    if (entry.type === 1) live.set(k, entry.value);
  }
  return live;
}

// ===== LevelDB Writer (WAL + Minimal MANIFEST) =====

function encodeWriteBatch(
  sequence: bigint,
  ops: Array<{ key: Uint8Array; value: Uint8Array | null }>,
): Uint8Array {
  const buf: number[] = [];
  const header = new Uint8Array(12);
  writeU64LE(header, 0, sequence);
  writeU32LE(header, 8, ops.length);
  for (let i = 0; i < 12; i++) buf.push(header[i]!);

  for (const op of ops) {
    if (op.value === null) {
      buf.push(0);
      writeVarint(buf, op.key.length);
      for (let i = 0; i < op.key.length; i++) buf.push(op.key[i]!);
    } else {
      buf.push(1);
      writeVarint(buf, op.key.length);
      for (let i = 0; i < op.key.length; i++) buf.push(op.key[i]!);
      writeVarint(buf, op.value.length);
      for (let i = 0; i < op.value.length; i++) buf.push(op.value[i]!);
    }
  }
  return new Uint8Array(buf);
}

function wrapWalRecords(payload: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let pos = 0;
  let offset = 0;
  let first = true;

  while (first || offset < payload.length) {
    const blockLeft = WAL_BLOCK_SIZE - (pos % WAL_BLOCK_SIZE);
    if (blockLeft < 7) {
      chunks.push(new Uint8Array(blockLeft));
      pos += blockLeft;
      continue;
    }

    const remaining = payload.length - offset;
    const take = Math.min(remaining, blockLeft - 7);
    const slice = payload.subarray(offset, offset + take);
    offset += take;
    const more = offset < payload.length;

    let recordType: number;
    if (first && !more) recordType = WAL_TYPE_FULL;
    else if (first) recordType = WAL_TYPE_FIRST;
    else if (more) recordType = WAL_TYPE_MIDDLE;
    else recordType = WAL_TYPE_LAST;

    const crcInput = new Uint8Array(1 + slice.length);
    crcInput[0] = recordType;
    crcInput.set(slice, 1);
    const maskedCrc = maskLevelDbCrc(crc32c(crcInput));

    const header = new Uint8Array(7);
    writeU32LE(header, 0, maskedCrc);
    writeU16LE(header, 4, slice.length);
    header[6] = recordType;

    chunks.push(header, slice);
    pos += 7 + take;
    first = false;
  }

  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}

function buildMinimalManifest(lastSequence: bigint): Uint8Array {
  const edit: number[] = [];
  const comparator = UTF8_ENCODER.encode('leveldb.BytewiseComparator');
  // kComparator = 1
  writeVarint(edit, 1);
  writeVarint(edit, comparator.length);
  for (const b of comparator) edit.push(b);
  // kLogNumber = 2 -> 000003.log
  writeVarint(edit, 2);
  writeVarint(edit, 3);
  // kNextFileNumber = 3 -> 4
  writeVarint(edit, 3);
  writeVarint(edit, 4);
  // kLastSequence = 4
  writeVarint(edit, 4);
  writeVarint(edit, lastSequence);
  return wrapWalRecords(new Uint8Array(edit));
}

// ===== WeType Key & Value Codecs =====

function decodeWeTypeValue(stored: Uint8Array): Uint8Array {
  const out = new Uint8Array(stored.length);
  for (let i = 0; i < stored.length; i++) {
    out[i] = (stored[i]! - VALUE_SHIFT) & 0xff;
  }
  return out;
}

function encodeWeTypeValue(plain: Uint8Array): Uint8Array {
  const out = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) {
    out[i] = (plain[i]! + VALUE_SHIFT) & 0xff;
  }
  return out;
}

function isWeTypeRecord(decoded: Uint8Array): boolean {
  if (decoded.length < 14) return false;
  const n = decoded.length;
  for (let i = 0; i < FOOTER_MAGIC.length; i++) {
    if (decoded[n - 7 + i] !== FOOTER_MAGIC[i]) return false;
  }
  return decoded[n - 8] === ((n - 14) & 0xff);
}

function tryParseWordRecord(
  decoded: Uint8Array,
): { word: string; count: number; timestamp: number } | null {
  if (decoded.length < 16 || decoded[0] !== 0 || !isWeTypeRecord(decoded)) return null;
  const wordLen = decoded[1]!;
  const wordOffset = decoded.length - 8 - wordLen;
  if (wordOffset < 15) return null;
  let word: string;
  try {
    word = UTF8_DECODER_STRICT.decode(decoded.subarray(wordOffset, wordOffset + wordLen));
  } catch {
    return null;
  }
  return {
    word,
    count: readU32LE(decoded, 3),
    timestamp: readU32LE(decoded, 7),
  };
}

function tryParseIndexRecord(decoded: Uint8Array): number | null {
  if (decoded.length < INDEX_PAYLOAD_LENGTH + 8 || decoded[0] !== 1 || !isWeTypeRecord(decoded)) {
    return null;
  }
  return decoded[1]!;
}

function writeRecordFooter(decoded: Uint8Array, payloadLength: number): void {
  decoded[payloadLength] = (decoded.length - 14) & 0xff;
  decoded.set(FOOTER_MAGIC, payloadLength + 1);
}

function buildWordValue(word: string, count: number, timestamp: number): Uint8Array {
  const wordBytes = UTF8_ENCODER.encode(word);
  if (wordBytes.length === 0 || wordBytes.length > 255) {
    throw new Error(`微信输入法词面字节长度超限：${wordBytes.length}`);
  }
  const decoded = new Uint8Array(11 + MINIMAL_BODY_LENGTH + wordBytes.length + 8);
  decoded[0] = 0;
  decoded[1] = wordBytes.length;
  decoded[2] = 0;
  writeU32LE(decoded, 3, count >>> 0);
  writeU32LE(decoded, 7, timestamp >>> 0);
  decoded.set(wordBytes, 11 + MINIMAL_BODY_LENGTH);
  writeRecordFooter(decoded, 11 + MINIMAL_BODY_LENGTH + wordBytes.length);
  return encodeWeTypeValue(decoded);
}

function buildIndexValue(frequency: number): Uint8Array {
  const decoded = new Uint8Array(INDEX_PAYLOAD_LENGTH + 8);
  decoded[0] = 1;
  decoded[1] = Math.max(0, Math.min(255, Math.round(frequency)));
  writeRecordFooter(decoded, INDEX_PAYLOAD_LENGTH);
  return encodeWeTypeValue(decoded);
}

function tryDecodeUtf8(bytes: Uint8Array): string | null {
  try {
    return UTF8_DECODER_STRICT.decode(bytes);
  } catch {
    return null;
  }
}

function sliceAfterAsciiPrefix(key: Uint8Array, prefix: string): Uint8Array | null {
  if (key.length <= prefix.length) return null;
  for (let i = 0; i < prefix.length; i++) {
    if (key[i] !== prefix.charCodeAt(i)) return null;
  }
  return key.subarray(prefix.length);
}

function tryParseIndexKey(
  key: Uint8Array,
  variant: WeTypeVariant,
): { pinyin: string; word: string; frequency: number; wordId: number } | null {
  let body = sliceAfterAsciiPrefix(key, UDP_PREFIX);
  if (!body) return null;

  let frequency = 0;
  let wordId = 0;
  if (variant === 'windows') {
    if (body.length <= WINDOWS_TAIL_LENGTH) return null;
    const tail = body.subarray(body.length - WINDOWS_TAIL_LENGTH);
    if (tail[5] !== 0 || tail[6] !== 0) return null;
    frequency = tail[0]!;
    wordId = readU32LE(tail, 1);
    body = body.subarray(0, body.length - WINDOWS_TAIL_LENGTH);
    if (body.length > 0 && body[body.length - 1] === SEPARATOR_BYTE) {
      body = body.subarray(0, body.length - 1);
    }
  }

  const sep = body.indexOf(SEPARATOR_BYTE);
  if (sep <= 0 || sep >= body.length - 1) return null;
  const pinyin = tryDecodeUtf8(body.subarray(0, sep));
  const word = tryDecodeUtf8(body.subarray(sep + 1));
  if (!pinyin || !word) return null;
  return { pinyin, word, frequency, wordId };
}

function buildIndexKeyBytes(
  pinyin: string,
  word: string,
  variant: WeTypeVariant,
  frequency: number,
  wordId: number,
): Uint8Array {
  const prefixBytes = UTF8_ENCODER.encode(UDP_PREFIX);
  const pyBytes = UTF8_ENCODER.encode(pinyin);
  const wordBytes = UTF8_ENCODER.encode(word);
  const tailLen = variant === 'windows' ? WINDOWS_TAIL_LENGTH + 1 : 0;
  const out = new Uint8Array(prefixBytes.length + pyBytes.length + 1 + wordBytes.length + tailLen);
  let offset = 0;
  out.set(prefixBytes, offset);
  offset += prefixBytes.length;
  out.set(pyBytes, offset);
  offset += pyBytes.length;
  out[offset++] = SEPARATOR_BYTE;
  out.set(wordBytes, offset);
  offset += wordBytes.length;

  if (variant === 'windows') {
    out[offset++] = SEPARATOR_BYTE;
    out[offset++] = Math.max(0, Math.min(255, Math.round(frequency)));
    writeU32LE(out, offset, wordId >>> 0);
    offset += 4;
    out[offset] = 0;
    out[offset + 1] = 0;
  }
  return out;
}

function detectWeTypeVariant(keys: Uint8Array[], dirPath = ''): WeTypeVariant {
  let win = 0;
  let mac = 0;
  for (const key of keys) {
    if (!sliceAfterAsciiPrefix(key, UDP_PREFIX)) continue;
    if (tryParseIndexKey(key, 'windows')) win++;
    else if (tryParseIndexKey(key, 'macos')) mac++;
  }
  if (win === 0 && mac === 0 && dirPath) {
    return dirPath.toLowerCase().includes('dictdir2') ? 'windows' : 'macos';
  }
  return win > 0 && win >= mac ? 'windows' : 'macos';
}

// ===== ZIP Directory Discovery & Sniffing =====

/** 快速扫描 ZIP 前 8KB 的本地文件头名称，无需整包解压即可区分 WeType 与 Gboard */
export function scanZipEntryNames(head: Uint8Array): string[] {
  const names: string[] = [];
  let pos = 0;
  while (pos + 30 <= head.length && names.length < 32) {
    if (
      head[pos] === 0x50 &&
      head[pos + 1] === 0x4b &&
      head[pos + 2] === 0x03 &&
      head[pos + 3] === 0x04
    ) {
      const compressedSize = readU32LE(head, pos + 18);
      const nameLen = readU16LE(head, pos + 26);
      const extraLen = readU16LE(head, pos + 28);
      if (pos + 30 + nameLen > head.length) break;
      const name = tryDecodeUtf8(head.subarray(pos + 30, pos + 30 + nameLen));
      if (name) names.push(name);
      const next = pos + 30 + nameLen + extraLen + compressedSize;
      if (next <= pos || next >= head.length) break;
      pos = next;
    } else {
      pos++;
    }
  }
  return names;
}

export function isLevelDbZipEntryName(name: string): boolean {
  const base = name.replaceAll('\\', '/').split('/').pop() ?? '';
  const lower = base.toLowerCase();
  return (
    base === 'CURRENT' ||
    base === 'LOCK' ||
    base.startsWith('MANIFEST-') ||
    lower.endsWith('.ldb') ||
    lower.endsWith('.sst') ||
    lower.endsWith('.log')
  );
}

function resolveZipDatabases(
  allFiles: Record<string, Uint8Array>,
): Array<{ dir: string; files: Map<string, Uint8Array> }> {
  const byDir = new Map<string, Map<string, Uint8Array>>();
  const dirsWithCurrent = new Set<string>();

  for (const [rawPath, bytes] of Object.entries(allFiles)) {
    const normalized = rawPath.replaceAll('\\', '/');
    if (normalized.endsWith('/')) continue;
    const slash = normalized.lastIndexOf('/');
    const dir = slash >= 0 ? normalized.slice(0, slash) : '';
    const base = slash >= 0 ? normalized.slice(slash + 1) : normalized;
    if (!base) continue;

    let bucket = byDir.get(dir);
    if (!bucket) {
      bucket = new Map<string, Uint8Array>();
      byDir.set(dir, bucket);
    }
    bucket.set(base, bytes);
    if (base === 'CURRENT') dirsWithCurrent.add(dir);
  }

  const dbs: Array<{ dir: string; files: Map<string, Uint8Array> }> = [];
  if (dirsWithCurrent.size > 0) {
    for (const dir of [...dirsWithCurrent].sort()) {
      dbs.push({ dir, files: byDir.get(dir)! });
    }
    return dbs;
  }

  // 回退：只要目录里有 .ldb / .sst / .log 即按 LevelDB 读取
  for (const [dir, files] of [...byDir.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const hasDbFile = [...files.keys()].some((k) => {
      const l = k.toLowerCase();
      return l.endsWith('.ldb') || l.endsWith('.sst') || l.endsWith('.log');
    });
    if (hasDbFile) dbs.push({ dir, files });
  }
  return dbs;
}

function normalizeWeTypePinyin(e: DictEntry): string {
  const raw =
    e.pinyin && e.pinyin.length > 0 ? e.pinyin.join(',') : e.code.trim().replaceAll(/[\s']+/g, ',');
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .join(',');
}

function isPureAscii(word: string): boolean {
  for (let i = 0; i < word.length; i++) {
    if (word.charCodeAt(i) >= 128) return false;
  }
  return word.length > 0;
}

async function importWeTypeDocument(data: Uint8Array): Promise<DictDocument> {
  const unzipped = unzipSync(data);
  const dbs = resolveZipDatabases(unzipped);
  if (dbs.length === 0) {
    throw new Error('压缩包中未找到微信输入法 LevelDB 目录（缺少 CURRENT 或 .ldb/.log 文件）');
  }

  const chinese = new Map<string, { pinyin: string; word: string; freq: number }>();
  const english = new Map<string, number>();
  const detectedVariants = new Set<WeTypeVariant>();

  for (const db of dbs) {
    const kv = readLevelDbDirectory(db.files);
    const keyBytesList = [...kv.keys()].map(latin1ToBytes);
    const variant = detectWeTypeVariant(keyBytesList, db.dir);
    detectedVariants.add(variant);

    // 1. !v2u!（macOS 拼音级首选词，uint32 词频优先）
    for (const [kStr, stored] of kv) {
      const keyBytes = latin1ToBytes(kStr);
      const pyBytes = sliceAfterAsciiPrefix(keyBytes, V2U_PREFIX);
      if (!pyBytes) continue;
      const pinyin = tryDecodeUtf8(pyBytes);
      if (!pinyin) continue;
      const rec = tryParseWordRecord(decodeWeTypeValue(stored));
      if (!rec?.word) continue;
      const id = `${pinyin}\u0001${rec.word}`;
      const existing = chinese.get(id);
      if (!existing || rec.count > existing.freq) {
        chinese.set(id, { pinyin, word: rec.word, freq: rec.count });
      }
    }

    // 2. !u_d_v_p!（Windows/macOS 全量候选索引）
    for (const [kStr, stored] of kv) {
      const keyBytes = latin1ToBytes(kStr);
      if (!sliceAfterAsciiPrefix(keyBytes, UDP_PREFIX)) continue;
      const parsed = tryParseIndexKey(keyBytes, variant);
      if (!parsed) continue;
      const freq =
        variant === 'windows'
          ? parsed.frequency
          : (tryParseIndexRecord(decodeWeTypeValue(stored)) ?? 0);
      const id = `${parsed.pinyin}\u0001${parsed.word}`;
      if (!chinese.has(id)) {
        chinese.set(id, {
          pinyin: parsed.pinyin,
          word: parsed.word,
          freq: Math.max(0, Math.min(255, freq)),
        });
      }
    }

    // 3. !en_fe!（英文词条）
    for (const [kStr, stored] of kv) {
      const keyBytes = latin1ToBytes(kStr);
      if (!sliceAfterAsciiPrefix(keyBytes, EN_FE_PREFIX)) continue;
      const rec = tryParseWordRecord(decodeWeTypeValue(stored));
      if (!rec?.word) continue;
      const existing = english.get(rec.word);
      if (existing === undefined || rec.count > existing) {
        english.set(rec.word, rec.count);
      }
    }
  }

  const entries: DictEntry[] = [];
  for (const item of chinese.values()) {
    const segments = item.pinyin
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) continue;
    entries.push(
      createEntry(item.word, {
        code: segments.join("'"),
        pinyin: segments,
        codeKind: 'syllable_pinyin',
        frequency: item.freq > 0 ? item.freq : undefined,
        section: 'main',
      }),
    );
  }

  for (const [word, freq] of english) {
    entries.push(
      createEntry(word, {
        code: '',
        codeKind: 'none',
        frequency: freq > 0 ? freq : undefined,
        section: 'english',
      }),
    );
  }

  const variantNote = [...detectedVariants].join(' / ');
  return {
    entries,
    docMeta: {
      sourceFormatId: 'wetype',
      title: `微信输入法个人词库 (${variantNote})`,
    },
    sectionStats: computeSectionStats(entries),
    notices: [`已解析 ${dbs.length} 个微信输入法 LevelDB 库（变体：${variantNote || 'windows'}）`],
  };
}

async function exportWeTypeDocument(
  doc: DictDocument,
  options?: Record<string, unknown>,
): Promise<Uint8Array> {
  const rawVariant = options?.wetypeVariant ?? options?.variant;
  const variant: WeTypeVariant = rawVariant === 'macos' ? 'macos' : 'windows';
  const timestamp = Math.floor(Date.now() / 1000) >>> 0;

  const ops: Array<{ key: Uint8Array; value: Uint8Array | null }> = [];
  const plannedV2u = new Map<string, { word: string; count: number }>();
  const seenEn = new Map<string, { word: string; count: number }>();
  let nextWordId = 1;

  for (const e of doc.entries) {
    const word = e.word.trim();
    if (!word || e.section === 'blacklist' || e.section === 'deleted') continue;
    const count = Math.max(0, Math.round(e.frequency ?? 1));

    if (isPureAscii(word)) {
      const lowerKey = word.toLowerCase();
      const prev = seenEn.get(lowerKey);
      if (!prev || count > prev.count) {
        seenEn.set(lowerKey, { word, count });
      }
      continue;
    }

    const pinyin = normalizeWeTypePinyin(e);
    if (!pinyin) continue;

    const clampedFreq = Math.max(1, Math.min(255, count || 1));
    ops.push({
      key: buildIndexKeyBytes(pinyin, word, variant, clampedFreq, nextWordId++),
      value: buildIndexValue(clampedFreq),
    });

    if (variant === 'macos') {
      const prev = plannedV2u.get(pinyin);
      if (!prev || count > prev.count) {
        plannedV2u.set(pinyin, { word, count: Math.max(1, count) });
      }
    }
  }

  for (const [lower, item] of seenEn) {
    ops.push({
      key: UTF8_ENCODER.encode(EN_FE_PREFIX + lower),
      value: buildWordValue(item.word, Math.max(1, item.count), timestamp),
    });
  }

  for (const [pinyin, item] of plannedV2u) {
    ops.push({
      key: UTF8_ENCODER.encode(V2U_PREFIX + pinyin),
      value: buildWordValue(item.word, item.count, timestamp),
    });
  }

  const batchPayload = encodeWriteBatch(1n, ops);
  const logBytes = wrapWalRecords(batchPayload);
  const manifestBytes = buildMinimalManifest(BigInt(ops.length));
  const prefix = variant === 'macos' ? 'userDict/v5/dictx/' : 'DictDir2/v5/dictx/';

  return zipSync(
    {
      [`${prefix}CURRENT`]: UTF8_ENCODER.encode('MANIFEST-000001\n'),
      [`${prefix}MANIFEST-000001`]: manifestBytes,
      [`${prefix}000003.log`]: logBytes,
      [`${prefix}LOCK`]: new Uint8Array(0),
    },
    { level: 0 },
  );
}

export const weTypeFormat: FormatPlugin = {
  meta: {
    id: 'wetype',
    name: '微信输入法个人词库',
    category: 'pinyin',
    extensions: ['.zip'],
    isBinary: true,
    canImport: true,
    canExport: true,
    description:
      '微信输入法 LevelDB 个人词库（支持直接拖入 v5 账户文件夹或 .zip 压缩包，兼容 Windows / macOS 双向读写）',
  },
  sniff(head, filename) {
    if (!startsWithBytes(head, ZIP_MAGIC)) return 0;
    const entryNames = scanZipEntryNames(head);
    if (entryNames.some(isLevelDbZipEntryName)) return 0.99;
    const lower = filename.toLowerCase();
    if (lower.includes('wetype') || lower.includes('wechat') || lower.includes('dictdir')) {
      return 0.95;
    }
    return 0;
  },
  import: async (data) => (await importWeTypeDocument(data)).entries,
  importDocument: importWeTypeDocument,
  export: (entries, options) =>
    exportWeTypeDocument({ entries, docMeta: {}, sectionStats: {}, notices: [] }, options),
  exportDocument: exportWeTypeDocument,
};
