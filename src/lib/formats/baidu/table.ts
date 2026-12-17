import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 百度手机码表：编码<TAB>词条（兼容空格导入，默认按码排序） */
export const baiduTableFormat: FormatPlugin = {
  meta: {
    id: 'baidu_table',
    name: '百度手机码表',
    ecosystem: 'baidu',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '百度手机输入法自定义纯文本码表（编码 <TAB> 词条）',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: true, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
        supportsRank: false,
        requiresCodeSort: true,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const lower = filename.toLowerCase();
    if (!lower.includes('baidu') && !lower.includes('shouji')) return 0;
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 8192))).slice(0, 20);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^[a-zA-Z0-9;.,/]+[\t\s]+\S+$/.test(line)) matched++;
    }
    return matched / lines.length >= 0.7 ? 0.88 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const parts = line.includes('\t') ? line.split('\t') : line.split(/\s+/);
      if (parts.length < 2) continue;
      const code = parts[0]!.trim();
      const word = parts[1]!.trim();
      if (word) entries.push(createEntry(word, { code, codeKind: 'shape' }));
    }
    return entries;
  },
  async export(entries, options) {
    const valid = entries
      .filter((e) => e.word && e.code)
      .slice()
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const lines = valid.map((e) => `${e.code}\t${e.word}`);
    return encodeTextLines(lines, options, baiduTableFormat.meta.spec.ioDefaults);
  },
};
