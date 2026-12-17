import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeUtf16Le } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const MASK = 0x2d382324;
const TABLE = 'qogjOuCRNkfil5p4SQ3LAmxGKZTdesvB6z_YPahMI9t80rJyHW1DEwFbc7nUVX2-';
const DECODE_TABLE = new Uint8Array(256);
for (let i = 0; i < TABLE.length; i++) {
  DECODE_TABLE[TABLE.charCodeAt(i)] = i;
}

function decodeLine(raw: Uint8Array): Uint8Array | null {
  if (raw.length < 2 || raw.length % 4 !== 2) return null;
  const rem = raw[raw.length - 2]! - 65;
  if (rem < 0 || rem > 2 || raw[raw.length - 1] !== 0) return null;

  const mapped = new Uint8Array(raw.length - 2);
  for (let i = 0; i < mapped.length; i++) {
    mapped[i] = DECODE_TABLE[raw[i]!]!;
  }

  const out: number[] = [];
  for (let i = 0; i < mapped.length; i += 4) {
    const hi = mapped[i + 3]!;
    out.push((mapped[i]! | ((hi & 0b110000) << 2)) & 0xff);
    out.push((mapped[i + 1]! | ((hi & 0b1100) << 4)) & 0xff);
    out.push((mapped[i + 2]! | ((hi & 0b11) << 6)) & 0xff);
  }

  if (rem !== 0) {
    for (let i = 0; i < 3 - rem; i++) {
      if (out[out.length - 1] !== 0) return null;
      out.pop();
    }
  }

  const result = new Uint8Array(out);
  const view = new DataView(result.buffer);
  for (let i = 0; i < result.length; i += 4) {
    if (i + 4 > result.length) {
      const tail = new Uint8Array(4);
      tail.set(result.subarray(i));
      const tv = new DataView(tail.buffer);
      tv.setUint32(0, (MASK ^ tv.getUint32(0, true)) >>> 0, true);
      result.set(tail.subarray(0, result.length - i), i);
      break;
    }
    let chunk = (MASK ^ view.getUint32(i, true)) >>> 0;
    chunk = (((chunk & 0x1fffffff) << 3) | (chunk >>> 29)) >>> 0;
    view.setUint32(i, chunk, true);
  }

  return result;
}

export const baiduBakFormat: FormatPlugin = {
  meta: {
    id: 'baidu_bak',
    name: '百度输入法词库备份',
    ecosystem: 'baidu',
    category: 'pinyin',
    extensions: ['.bin'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L3',
    description: '百度输入法个人词库导出加密备份 (.bin)',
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
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason: '百度私有用户词库备份格式，仅支持解析提取',
      },
    },
  },
  sniff(head, filename) {
    if (head.length < 10 || head[0] !== 0xff || head[1] !== 0xfe) return 0;
    for (let pos = 2; pos + 2 <= head.length; pos += 2) {
      if (head[pos] === 0x0a && head[pos + 1] === 0x00) {
        const decoded = decodeLine(head.subarray(2, pos));
        if (decoded) {
          const text = decodeUtf16Le(decoded);
          if (text.includes('<') || text.includes('(') || filename.toLowerCase().endsWith('.bin')) {
            return 0.96;
          }
        }
        break;
      }
    }
    return 0;
  },
  async import(data) {
    if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xfe) {
      throw new Error('无效的百度词库备份文件头（期望 FF FE）');
    }

    const entries: DictEntry[] = [];
    let section: 'cnword' | 'enword' | 'sysusrword' = 'cnword';

    let pos = 2;
    while (pos + 2 <= data.length) {
      let lineEnd = pos;
      let foundNewline = false;
      while (lineEnd + 2 <= data.length) {
        if (data[lineEnd] === 0x0a && data[lineEnd + 1] === 0x00) {
          foundNewline = true;
          break;
        }
        lineEnd += 2;
      }
      if (!foundNewline) break;

      const rawLine = data.subarray(pos, lineEnd);
      pos = lineEnd + 2;

      const decoded = decodeLine(rawLine);
      if (!decoded) continue;
      const line = decodeUtf16Le(decoded).trim();
      if (!line) continue;

      if (line === '<cnword>') {
        section = 'cnword';
        continue;
      }
      if (line === '<enword>') {
        section = 'enword';
        continue;
      }
      if (line === '<sysusrword>') {
        section = 'sysusrword';
        continue;
      }

      if (section === 'cnword') {
        const parts = line.split(' ');
        if (parts.length < 2) continue;
        const token = parts[0]!;
        const openIdx = token.indexOf('(');
        const closeIdx = token.lastIndexOf(')');
        if (openIdx <= 0 || closeIdx <= openIdx) continue;
        const word = token.slice(0, openIdx);
        const pys = token
          .slice(openIdx + 1, closeIdx)
          .split('|')
          .filter(Boolean);
        const rank = Number.parseInt(parts[1]!, 10);
        if (word) {
          entries.push(
            createEntry(word, {
              pinyin: pys,
              code: pys.join("'"),
              rank: Number.isFinite(rank) ? rank : undefined,
              codeKind: 'pinyin',
            }),
          );
        }
      } else if (section === 'enword') {
        const word = line.split(' ')[0]?.trim() ?? '';
        if (word) {
          entries.push(createEntry(word, { code: word, codeKind: 'english' }));
        }
      }
    }

    return entries;
  },
};
