import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader, decodeUtf16Le } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const SM_LIST = [
  '',
  'b',
  'c',
  'ch',
  'd',
  'f',
  'g',
  'h',
  'j',
  'k',
  'l',
  'm',
  'n',
  'p',
  'q',
  'r',
  's',
  'sh',
  't',
  'w',
  'x',
  'y',
  'z',
  'zh',
];

const YM_LIST = [
  'ang',
  'a',
  'ai',
  'an',
  'ang',
  'ao',
  'e',
  'ei',
  'en',
  'eng',
  'er',
  'i',
  'ia',
  'ian',
  'iang',
  'iao',
  'ie',
  'in',
  'ing',
  'iong',
  'iu',
  'o',
  'ong',
  'ou',
  'u',
  'ua',
  'uai',
  'uan',
  'uang',
  'ue',
  'ui',
  'un',
  'uo',
  'v',
];

const gbkDecoder = new TextDecoder('gb18030');

export const ziguangUwlFormat: FormatPlugin = {
  meta: {
    id: 'ziguang_uwl',
    name: '紫光华宇拼音词库',
    ecosystem: 'other',
    category: 'pinyin',
    extensions: ['.uwl'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L3',
    description: '紫光华宇拼音二进制词库 (.uwl)',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason: '紫光/华宇拼音私有分页索引二进制格式，仅支持解析',
      },
    },
  },
  sniff(head, filename) {
    if (
      head.length >= 4 &&
      head[0] === 0x55 &&
      head[1] === 0x57 &&
      (head[2] === 0x08 || head[2] === 0x09)
    ) {
      return 0.99;
    }
    return filename.toLowerCase().endsWith('.uwl') ? 0.85 : 0;
  },
  async import(data) {
    const r = new BinaryReader(data);
    r.seek(2);
    const encFlag = r.readUint8();
    if (encFlag !== 0x08 && encFlag !== 0x09) {
      throw new Error(`不支持的紫光词库编码标记: 0x${encFlag.toString(16)}`);
    }
    const decodeWord = (bytes: Uint8Array): string =>
      encFlag === 0x08 ? gbkDecoder.decode(bytes) : decodeUtf16Le(bytes);

    r.seek(0x48);
    const partCount = r.readUint32();
    const entries: DictEntry[] = [];

    for (let p = 0; p < partCount; p++) {
      const partOffset = 0xc00 + (p << 10);
      if (partOffset + 16 > data.length) break;
      r.seek(partOffset + 12);
      const maxBytes = r.readUint32();

      let curr = 0;
      while (curr < maxBytes && r.remaining >= 4) {
        const b0 = r.readUint8();
        const b1 = r.readUint8();
        const freq = r.readUint16();
        const wordLen = (b0 % 0x80) - 1;
        const pyLen = (b1 & 0x0f) * 2 + Math.floor(b0 / 0x80);
        if (wordLen <= 0 || pyLen <= 0) break;

        curr += 4 + wordLen + pyLen * 2;
        const pinyin: string[] = [];
        for (let i = 0; i < pyLen && r.remaining >= 2; i++) {
          const bsm = r.readUint8();
          const bym = r.readUint8();
          const smIdx = bsm & 0x1f;
          const ymIdx = (bsm >> 5) + (bym << 3);
          if (bym >= 0x10 || smIdx >= SM_LIST.length || ymIdx >= YM_LIST.length) {
            break;
          }
          pinyin.push((SM_LIST[smIdx] ?? '') + (YM_LIST[ymIdx] ?? ''));
        }

        const wordBytes = r.readBytes(wordLen);
        const word = decodeWord(wordBytes);
        if (word) {
          entries.push(
            createEntry(word, {
              pinyin,
              code: pinyin.join("'"),
              frequency: freq || undefined,
              codeKind: 'pinyin',
            }),
          );
        }
      }
    }

    return entries;
  },
};
