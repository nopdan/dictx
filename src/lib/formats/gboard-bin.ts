import { createEntry, type DictEntry } from '../core/types.ts';
import { startsWithBytes } from './binary.ts';
import type { FormatPlugin } from './types.ts';

const GBOARD_BIN_MAGIC = [0x96, 0xa4, 0xcb, 0xa7];
const ASCII_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder('utf-8');

const MARKER_DA_TRIE = ASCII_ENCODER.encode('DA-TRIE\0');
const MARKER_FPT = ASCII_ENCODER.encode('FixedPhraseTable');
const MARKER_P_TABLE = ASCII_ENCODER.encode('P-TABLE\0');

/** Gboard PUA 声母反查表（byte 2） */
const INITIAL_BY_BYTE: Record<number, string> = {
  129: '',
  130: 'b',
  131: 'c',
  132: 'ch',
  133: 'd',
  134: 'f',
  135: 'g',
  136: 'h',
  137: 'j',
  138: 'k',
  139: 'l',
  140: 'm',
  141: 'n',
  142: 'p',
  143: 'q',
  144: 'r',
  145: 's',
  146: 'sh',
  147: 't',
  148: 'w',
  149: 'x',
  150: 'y',
  151: 'z',
  152: 'zh',
};

/** Gboard PUA 韵母反查表（byte 3, c1 完整形式） */
const FINAL_BY_BYTE: Record<number, string> = {
  130: 'ang',
  131: 'ei',
  133: 'ai',
  134: 'in',
  135: 'iu',
  136: 'ong',
  137: 'ao',
  138: 'an',
  139: 'uai',
  140: 'en',
  141: 'iong',
  142: 'uan',
  143: 'ia',
  144: 'ing',
  145: 'ie',
  146: 'er',
  147: 'iao',
  148: 'ian',
  150: 'eng',
  151: 'iang',
  152: 'ui',
  154: 'uang',
  155: 'a',
  156: 'e',
  157: 'i',
  158: 'o',
  159: 'uo',
  160: 'un',
  161: 'u',
  162: 'v',
  163: 've',
  164: 'ou',
  165: 'ua',
};

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, start = 0): number {
  const limit = haystack.length - needle.length;
  outer: for (let i = start; i <= limit; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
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

function readI32LE(data: Uint8Array, offset: number): number {
  return (
    data[offset]! | (data[offset + 1]! << 8) | (data[offset + 2]! << 16) | (data[offset + 3]! << 24)
  );
}

/** 沿 DA-TRIE check 指针回溯至根节点（索引 1），还原节点字节路径 */
function traceNodePath(
  data: Uint8Array,
  nodeBase: number,
  nodeCount: number,
  target: number,
): Uint8Array | null {
  const reversed: number[] = [];
  let idx = target;
  let guard = 0;

  while (idx !== 1 && guard++ < 4096) {
    if (idx < 0 || idx >= nodeCount) return null;
    const parent = readI32LE(data, nodeBase + idx * 8 + 4);
    if (parent < 0 || parent >= nodeCount) return null;
    const parentBase = readI32LE(data, nodeBase + parent * 8);
    const ch = idx - parentBase;
    if (ch < 0 || ch > 255) return null;
    reversed.push(ch);
    idx = parent;
  }

  if (idx !== 1) return null;
  reversed.reverse();
  return new Uint8Array(reversed);
}

function decodeValWord(path: Uint8Array): string {
  const len = path.length > 0 && path[path.length - 1] === 0 ? path.length - 1 : path.length;
  return UTF8_DECODER.decode(path.subarray(0, len));
}

/** 解码 Gboard KEY 路径中的 3 字节 PUA 拼音序列（ve 还原为标准 ue，参考 commit 4499eaf） */
function decodeGboardPinyin(path: Uint8Array): string[] {
  const result: string[] = [];
  let i = 0;
  while (i < path.length) {
    const b = path[i]!;
    if (b === 0) break;
    if (b < 128) {
      i++;
      continue;
    }
    if (b !== 0xee || i + 2 >= path.length) return result;
    const iniByte = path[i + 1]!;
    const finByte = path[i + 2]!;
    if (finByte === 0x80) {
      // c0 缩写形式（仅声母），跳过
      i += 3;
      continue;
    }
    const ini = INITIAL_BY_BYTE[iniByte];
    const fin = FINAL_BY_BYTE[finByte];
    if (ini === undefined || fin === undefined) return result;
    let syl = ini + fin;
    if (syl.endsWith('ve')) {
      syl = `${syl.slice(0, -2)}ue`;
    }
    result.push(syl);
    i += 3;
  }
  return result;
}

export function decodeGboardBinary(data: Uint8Array): DictEntry[] {
  const da = indexOfBytes(data, MARKER_DA_TRIE);
  if (da < 0 || da + 32 > data.length) {
    throw new Error('不是有效的 Gboard 二进制词典：找不到 DA-TRIE 区块');
  }
  const nodeCount = readU32LE(data, da + 28);
  const nodeBase = da + 16 + 536;
  if (nodeBase + nodeCount * 8 > data.length) {
    throw new Error('Gboard DA-TRIE 节点区截断');
  }

  const f1 = indexOfBytes(data, MARKER_FPT);
  if (f1 < 0) {
    throw new Error('不是有效的 Gboard 二进制词典：找不到 FPT1 区块');
  }
  const pt = indexOfBytes(data, MARKER_P_TABLE, f1 + 1);
  if (pt < 0) {
    throw new Error('不是有效的 Gboard 二进制词典：找不到 P-TABLE 区块');
  }
  const f2 = indexOfBytes(data, MARKER_FPT, f1 + 1);
  if (f2 < 0 || f2 + 28 > data.length) {
    throw new Error('不是有效的 Gboard 二进制词典：找不到 FPT2 区块');
  }

  const f2Count = readU32LE(data, f2 + 20);
  const f2Base = f2 + 28;

  // 变体记录常排在 KEY 记录之前，因此按词面汇总后仅以 KEY 条目（flags & 0x40）的拼音与频次为准
  const pinyinOf = new Map<string, string[]>();
  const rankOf = new Map<string, number>();
  const order: string[] = [];

  for (let e = 0; e < f2Count; e++) {
    const off = f2Base + e * 14;
    if (off + 14 > data.length) break;
    const keyNode = readU32LE(data, off);
    const valNode = readU32LE(data, off + 4);
    const metaWord = readU32LE(data, off + 8);
    const flags = metaWord >>> 24;

    if ((flags & 0x08) !== 0) continue; // VAL 条目，不是词

    const valPath = traceNodePath(data, nodeBase, nodeCount, valNode);
    if (!valPath || valPath.length === 0) continue;
    const word = decodeValWord(valPath);
    if (!word) continue;

    if (!pinyinOf.has(word)) {
      pinyinOf.set(word, []);
      rankOf.set(word, 0);
      order.push(word);
    }

    if ((flags & 0x40) !== 0) {
      const keyPath = traceNodePath(data, nodeBase, nodeCount, keyNode);
      if (keyPath) {
        pinyinOf.set(word, decodeGboardPinyin(keyPath));
      }
      const freq = metaWord & 0xffffff;
      if (freq > (rankOf.get(word) ?? 0)) {
        rankOf.set(word, freq);
      }
    }
  }

  const entries: DictEntry[] = [];
  for (const word of order) {
    const syls = pinyinOf.get(word) ?? [];
    const freq = rankOf.get(word) ?? 0;
    entries.push(
      createEntry(word, {
        code: syls.join("'"),
        pinyin: syls.length > 0 ? syls : undefined,
        codeKind: syls.length > 0 ? 'syllable_pinyin' : 'none',
        frequency: freq > 0 ? freq : undefined,
      }),
    );
  }
  return entries;
}

export const gboardBinFormat: FormatPlugin = {
  meta: {
    id: 'gboardbin',
    name: 'Gboard 二进制词典',
    category: 'pinyin',
    extensions: ['.dict', ''],
    isBinary: true,
    canImport: true,
    canExport: false,
    description:
      'Gboard 底层自学习二进制用户词典 (user_dict_3_3，DA-TRIE + FixedPhraseTable 解析，自动还原 ve→ue)',
  },
  sniff(head, filename) {
    if (startsWithBytes(head, GBOARD_BIN_MAGIC) && indexOfBytes(head, MARKER_DA_TRIE) >= 0) {
      return 0.99;
    }
    if (indexOfBytes(head, MARKER_DA_TRIE) >= 0) {
      return 0.95;
    }
    if (startsWithBytes(head, GBOARD_BIN_MAGIC)) {
      return filename.toLowerCase().includes('user_dict') ? 0.95 : 0.85;
    }
    return 0;
  },
  async import(data) {
    return decodeGboardBinary(data);
  },
};
