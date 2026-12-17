import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 冰凌五笔码表：[CODETABLE] 后 编码<TAB>词条 */
export const binglingTxtFormat: FormatPlugin = {
  meta: {
    id: 'bingling_txt',
    name: '冰凌五笔码表',
    ecosystem: 'shape',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '冰凌输入法纯文本码表（自动识别 [CODETABLE] 标记，编码 <TAB> 词条）',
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
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('[CODETABLE]')) return 0.96;
    const lines = splitNonEmptyLines(sample)
      .filter((l) => !l.startsWith('#') && !l.startsWith(';'))
      .slice(0, 15);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length === 2 && /^[a-z]{1,6}$/.test(parts[0]!.trim())) {
        matched++;
      }
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().includes('bingling') ? 0.94 : 0.76;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const rawLines = text.split(/\r?\n/);
    const markerIdx = rawLines.findIndex((l) => l.trim().toUpperCase() === '[CODETABLE]');
    const startIdx = markerIdx >= 0 ? markerIdx + 1 : 0;
    const entries: DictEntry[] = [];
    for (let i = startIdx; i < rawLines.length; i++) {
      const line = rawLines[i]!.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const parts = line.split('\t');
      if (parts.length < 2) continue;
      entries.push(createEntry(parts[1]!.trim(), { code: parts[0]!.trim(), codeKind: 'shape' }));
    }
    return entries;
  },
  async export(entries, options) {
    const valid = entries
      .filter((e) => e.word && e.code)
      .slice()
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
    const lines = ['[CODETABLE]', ...valid.map((e) => `${e.code}\t${e.word}`)];
    return encodeTextLines(lines, options, binglingTxtFormat.meta.spec.ioDefaults);
  },
};
