import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 纯词组：每行一个词 */
export const wordsOnlyFormat: FormatPlugin = {
  meta: {
    id: 'words',
    name: '纯词组',
    ecosystem: 'generic',
    category: 'words',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: '无编码纯词组列表，每行一个词条 (.txt)',
    spec: {
      paradigm: 'generic',
      codeSpec: { kind: 'none', required: false, separator: 'auto', umlaut: 'any' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
        supportsRank: false,
        requiresCodeSort: false,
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
    if (!filename.toLowerCase().endsWith('.txt')) return 0;
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 4096)))
      .filter((l) => !l.startsWith('#') && !l.startsWith(';'))
      .slice(0, 15);
    if (lines.length === 0) return 0;
    const singleToken = lines.filter((l) => !l.includes('\t') && !l.includes(' ')).length;
    return singleToken / lines.length >= 0.8 ? 0.55 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const word = rawLine.trim();
      if (!word || word.startsWith('#') || word.startsWith(';')) continue;
      entries.push(createEntry(word, { codeKind: 'none' }));
    }
    return entries;
  },
  async export(entries, options) {
    const lines = entries.filter((e) => e.word).map((e) => e.word);
    return encodeTextLines(lines, options);
  },
};
