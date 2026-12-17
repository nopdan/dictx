import { unzipSync, zipSync } from 'fflate';
import { createEntry, type DictEntry } from '../../core/types.ts';
import {
  decodeUtf8Strict,
  encodeUtf8,
  isLevelDbZipEntryName,
  latin1ToBytes,
  readU32LE,
  scanZipEntryNames,
  startsWithBytes,
  writeU32LE,
} from '../core/binary.ts';
import {
  buildMinimalManifest,
  encodeWriteBatch,
  type LevelDbWriteOp,
  readLevelDbDirectory,
  wrapWalRecords,
} from '../core/codecs/leveldb.ts';
import { isPureAscii } from '../core/text.ts';
import { computeSectionStats, type DictDocument, type FormatPlugin } from '../core/types.ts';

export type WeTypeVariant = 'windows' | 'macos';

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const VALUE_SHIFT = 6;
const UDP_PREFIX = '!u_d_v_p!';
const V2U_PREFIX = '!v2u!';
const EN_FE_PREFIX = '!en_fe!';
const FOOTER_MAGIC = new Uint8Array([0xfa, 0xfa, 0xfa, 0x54, 0x9f, 0x54, 0x9f]);
const MINIMAL_BODY_LENGTH = 40;
const INDEX_PAYLOAD_LENGTH = 65;
const SEPARATOR_BYTE = 0x01;
const WINDOWS_TAIL_LENGTH = 7;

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
  const word = decodeUtf8Strict(decoded.subarray(wordOffset, wordOffset + wordLen));
  if (!word) return null;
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
  const wordBytes = encodeUtf8(word);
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
  const pinyin = decodeUtf8Strict(body.subarray(0, sep));
  const word = decodeUtf8Strict(body.subarray(sep + 1));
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
  const prefixBytes = encodeUtf8(UDP_PREFIX);
  const pyBytes = encodeUtf8(pinyin);
  const wordBytes = encodeUtf8(word);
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
    .map((s) =>
      s.trim().toLowerCase().replaceAll('ü', 'v').replaceAll('u:', 'v').replaceAll(/[1-5]/g, ''),
    )
    .filter(Boolean)
    .join(',');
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

    for (const [kStr, stored] of kv) {
      const keyBytes = latin1ToBytes(kStr);
      const pyBytes = sliceAfterAsciiPrefix(keyBytes, V2U_PREFIX);
      if (!pyBytes) continue;
      const pinyin = decodeUtf8Strict(pyBytes);
      if (!pinyin) continue;
      const rec = tryParseWordRecord(decodeWeTypeValue(stored));
      if (!rec?.word) continue;
      const id = `${pinyin}\u0001${rec.word}`;
      const existing = chinese.get(id);
      if (!existing || rec.count > existing.freq) {
        chinese.set(id, { pinyin, word: rec.word, freq: rec.count });
      }
    }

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
      sourceFormatId: 'wetype_leveldb',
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

  const ops: LevelDbWriteOp[] = [];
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
      key: encodeUtf8(EN_FE_PREFIX + lower),
      value: buildWordValue(item.word, Math.max(1, item.count), timestamp),
    });
  }

  for (const [pinyin, item] of plannedV2u) {
    ops.push({
      key: encodeUtf8(V2U_PREFIX + pinyin),
      value: buildWordValue(item.word, item.count, timestamp),
    });
  }

  const batchPayload = encodeWriteBatch(1n, ops);
  const logBytes = wrapWalRecords(batchPayload);
  const manifestBytes = buildMinimalManifest(BigInt(ops.length));
  const prefix = variant === 'macos' ? 'userDict/v5/dictx/' : 'DictDir2/v5/dictx/';

  return zipSync(
    {
      [`${prefix}CURRENT`]: encodeUtf8('MANIFEST-000001\n'),
      [`${prefix}MANIFEST-000001`]: manifestBytes,
      [`${prefix}000003.log`]: logBytes,
      [`${prefix}LOCK`]: new Uint8Array(0),
    },
    { level: 0 },
  );
}

export const wetypeLeveldbFormat: FormatPlugin = {
  meta: {
    id: 'wetype_leveldb',
    name: '微信输入法个人词库',
    ecosystem: 'wetype',
    category: 'pinyin',
    extensions: ['.zip'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description:
      '微信输入法 LevelDB 个人词库（支持直接拖入 v5 账户文件夹或 .zip 压缩包，兼容 Windows / macOS 双向读写）',
    spec: {
      paradigm: 'user_memory',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main', 'english'], exportable: ['main', 'english'] },
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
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
