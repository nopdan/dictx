import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader, decodeUtf8Loose } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const asciiDecoder = new TextDecoder('ascii');

export const fcitx4MbFormat: FormatPlugin = {
  meta: {
    id: 'fcitx4_mb',
    name: 'Fcitx4 码表二进制',
    ecosystem: 'fcitx',
    category: 'wubi',
    extensions: ['.mb'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L3',
    description: 'Linux Fcitx4 输入法二进制码表 (.mb)',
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
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason: 'Fcitx4 二进制 .mb 需经 txt2mb 编译，请导出纯文本码表后编译',
      },
    },
  },
  sniff(head, filename) {
    if (!filename.toLowerCase().endsWith('.mb')) return 0;
    return head.length >= 0x60 && head[0] === 0x00 && head[1] === 0x00 ? 0.85 : 0.4;
  },
  async import(data) {
    if (data.length < 0x59) return [];
    const r = new BinaryReader(data);
    r.seek(0x55);
    const count = r.readUint32();
    const entries: DictEntry[] = [];

    for (let i = 0; i < count && r.remaining >= 9; i++) {
      const codeRaw = r.readBytes(5);
      let codeEnd = codeRaw.length;
      while (codeEnd > 0 && codeRaw[codeEnd - 1] === 0) codeEnd--;
      const code = asciiDecoder.decode(codeRaw.subarray(0, codeEnd));

      const wordSize = r.readUint32() - 1;
      if (wordSize <= 0 || wordSize > r.remaining) break;
      const word = decodeUtf8Loose(r.readBytes(wordSize));
      r.skip(10);

      if (word) {
        entries.push(createEntry(word, { code, codeKind: 'shape' }));
      }
    }
    return entries;
  },
};
