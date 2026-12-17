import {
  bytesToLatin1,
  concatBytes,
  encodeUtf8,
  readU16LE,
  readU32LE,
  readU64LE,
  writeU16LE,
  writeU32LE,
  writeU64LE,
} from '../binary.ts';
import { crc32c, maskLevelDbCrc } from './crc32c.ts';
import { snappyDecompress } from './snappy.ts';

const LEVELDB_TABLE_MAGIC = 0xdb4775248b80fb57n;
const LEVELDB_FOOTER_SIZE = 48;
const LEVELDB_BLOCK_TRAILER_SIZE = 5;
const WAL_BLOCK_SIZE = 32768;
const WAL_TYPE_FULL = 1;
const WAL_TYPE_FIRST = 2;
const WAL_TYPE_MIDDLE = 3;
const WAL_TYPE_LAST = 4;

export interface LevelDbRecord {
  key: Uint8Array;
  seq: bigint;
  type: number;
  value: Uint8Array;
}

export interface LevelDbWriteOp {
  key: Uint8Array;
  value: Uint8Array | null;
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

export function readLevelDbTable(table: Uint8Array): LevelDbRecord[] {
  if (table.length < LEVELDB_FOOTER_SIZE) return [];
  const footerStart = table.length - LEVELDB_FOOTER_SIZE;
  const footer = table.subarray(footerStart);
  const magic = readU64LE(footer, LEVELDB_FOOTER_SIZE - 8);
  if (magic !== LEVELDB_TABLE_MAGIC) return [];

  const state = { pos: 0 };
  readVarint64(footer, state);
  readVarint64(footer, state);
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

export function readLevelDbLog(data: Uint8Array): LevelDbRecord[] {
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

/** 合并读取单个 LevelDB 目录下的 SSTable 与 WAL，返回当前存活键值对（key 为 latin1 字节串） */
export function readLevelDbDirectory(files: Map<string, Uint8Array>): Map<string, Uint8Array> {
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

export function encodeWriteBatch(sequence: bigint, ops: LevelDbWriteOp[]): Uint8Array {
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

export function wrapWalRecords(payload: Uint8Array): Uint8Array {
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

export function buildMinimalManifest(lastSequence: bigint): Uint8Array {
  const edit: number[] = [];
  const comparator = encodeUtf8('leveldb.BytewiseComparator');
  writeVarint(edit, 1);
  writeVarint(edit, comparator.length);
  for (const b of comparator) edit.push(b);
  writeVarint(edit, 2);
  writeVarint(edit, 3);
  writeVarint(edit, 3);
  writeVarint(edit, 4);
  writeVarint(edit, 4);
  writeVarint(edit, lastSequence);
  return wrapWalRecords(new Uint8Array(edit));
}
