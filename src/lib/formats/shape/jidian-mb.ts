import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const asciiDecoder = new TextDecoder('ascii');

export const jidianMbFormat: FormatPlugin = {
  meta: {
    id: 'jidian_mb',
    name: '极点码表二进制',
    ecosystem: 'shape',
    category: 'wubi',
    extensions: ['.mb'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L2',
    description: '极点五笔二进制码表文件 (.mb)',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: true, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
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
        exportLimitationReason: '极点二进制 .mb 为专有编译产物，请导出「极点码表 (.txt)」后编译',
      },
    },
  },
  sniff(head, filename) {
    if (!filename.toLowerCase().endsWith('.mb')) return 0;
    return head.length >= 4 && head[0] === 0x00 && head[1] === 0x00 ? 0.5 : 0.85;
  },
  async import(data) {
    if (data.length <= 0x1b620) {
      throw new Error('文件体积不足，不是有效的极点二进制码表');
    }
    const r = new BinaryReader(data);
    r.seek(0x1b620);

    const entries: DictEntry[] = [];
    while (r.remaining > 3) {
      const codeLen = r.readUint8();
      if (codeLen === 0xff) {
        r.skip(1);
        continue;
      }
      const wordSize = r.readUint8();
      r.skip(1);
      if (codeLen + wordSize > r.remaining) break;

      const code = asciiDecoder.decode(r.readBytes(codeLen));
      const word = r.readUtf16Le(wordSize);
      if (word) {
        entries.push(createEntry(word, { code, codeKind: 'shape' }));
      }
    }
    return entries;
  },
};
