import { createEntry, type DictEntry } from '../core/types.ts';
import { BinaryReader } from './binary.ts';
import type { FormatPlugin } from './types.ts';

const asciiDecoder = new TextDecoder('ascii');
const utf8Decoder = new TextDecoder('utf-8');

export const jidianMbFormat: FormatPlugin = {
  meta: {
    id: 'jidian_mb',
    name: '极点码表二进制',
    category: 'wubi',
    extensions: ['.mb'],
    isBinary: true,
    canImport: true,
    canExport: false,
    description: '极点五笔二进制码表文件 (.mb)',
  },
  sniff(head, filename) {
    if (!filename.toLowerCase().endsWith('.mb')) return 0;
    // Fcitx4 头部通常远小于 0x1B620 且特征不同；大文件且非 fcitx 特征归极点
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

export const fcitx4MbFormat: FormatPlugin = {
  meta: {
    id: 'fcitx4_mb',
    name: 'Fcitx4 码表二进制',
    category: 'wubi',
    extensions: ['.mb'],
    isBinary: true,
    canImport: true,
    canExport: false,
    description: 'Linux Fcitx4 输入法二进制码表 (.mb)',
  },
  sniff(head, filename) {
    if (!filename.toLowerCase().endsWith('.mb')) return 0;
    return head.length >= 0x60 && head[0] === 0x00 && head[1] === 0x00 ? 0.85 : 0.4;
  },
  async import(data) {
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
      const word = utf8Decoder.decode(r.readBytes(wordSize));
      r.skip(10);

      if (word) {
        entries.push(createEntry(word, { code, codeKind: 'shape' }));
      }
    }
    return entries;
  },
};
