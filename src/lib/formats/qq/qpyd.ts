import { unzlibSync } from 'fflate';
import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader, startsWithBytes } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const QPYD_MAGICS = [
  [0x09, 0xa6, 0x1e, 0x7d],
  [0x99, 0x09, 0xeb, 0xac],
];
const asciiDecoder = new TextDecoder('ascii');

export const qqQpydFormat: FormatPlugin = {
  meta: {
    id: 'qq_qpyd',
    name: 'QQ 拼音分类词库',
    ecosystem: 'qq',
    category: 'pinyin',
    extensions: ['.qpyd'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L2',
    description: 'QQ 拼音 v6 以下 zlib 压缩分类词库 (.qpyd)',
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
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason: '旧版 QQ 拼音 zlib 压缩私有分类词库，新版请导出 .qcel',
      },
    },
  },
  sniff(head, filename) {
    if (QPYD_MAGICS.some((m) => startsWithBytes(head, m))) return 0.99;
    return filename.toLowerCase().endsWith('.qpyd') ? 0.9 : 0;
  },
  async import(data) {
    if (data.length < 0x48) {
      throw new Error('无效的 QQ 分类词库结构');
    }
    const r = new BinaryReader(data);
    r.seek(0x38);
    const zipOffset = r.readUint32();
    const zipSize = r.readUint32();
    r.seek(0x44);
    const entryCount = r.readUint32();

    if (zipOffset >= data.length || entryCount === 0) {
      throw new Error('无效的 QQ 分类词库结构');
    }

    const compressed = data.subarray(zipOffset, Math.min(data.length, zipOffset + zipSize));
    const unzipped = unzlibSync(compressed);
    const body = new BinaryReader(unzipped);

    const entries: DictEntry[] = [];
    for (let i = 0; i < entryCount && i * 10 + 10 <= unzipped.length; i++) {
      body.seek(i * 10);
      const codeLen = body.readUint8();
      const wordByteLen = body.readUint8();
      body.skip(4);
      const offset = body.readUint32();
      if (offset >= unzipped.length) continue;

      body.seek(offset);
      const code = asciiDecoder.decode(body.readBytes(codeLen));
      const word = body.readUtf16Le(wordByteLen);
      if (word) {
        const pinyin = code.split("'").filter(Boolean);
        entries.push(
          createEntry(word, {
            pinyin,
            code,
            codeKind: 'pinyin',
          }),
        );
      }
    }

    return entries;
  },
};
