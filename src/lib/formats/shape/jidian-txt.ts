import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 极点五笔码表：编码 词1 词2 ... */
export const jidianTxtFormat: FormatPlugin = {
  meta: {
    id: 'jidian_txt',
    name: '极点码表',
    ecosystem: 'shape',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '极点五笔纯文本码表（编码 词1 词2...）',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: true, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
        supportsRank: true,
        requiresCodeSort: false,
      },
      wordSpec: { forbidWhitespace: true },
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head) {
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 4096)))
      .filter((l) => !l.startsWith('#') && !l.startsWith(';'))
      .slice(0, 15);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^[a-z]{1,6}\s+\S+/.test(line) && !line.includes('\t')) {
        matched++;
      }
    }
    return matched / lines.length >= 0.7 ? 0.8 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const code = parts[0]!;
      let rank = 0;
      for (let i = 1; i < parts.length; i++) {
        let word = parts[i]!;
        if (!word) continue;
        let flags: string[] | undefined;
        if (word.length > 1 && word.startsWith('~')) {
          word = word.slice(1);
          flags = ['rare'];
        } else if (word.length > 1 && word.startsWith('^')) {
          word = word.slice(1);
          flags = ['user'];
        }
        rank++;
        entries.push(createEntry(word, { code, rank, flags, codeKind: 'shape' }));
      }
    }
    return entries;
  },
  async export(entries, options) {
    const grouped = new Map<string, Array<{ entry: DictEntry; origIdx: number }>>();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (
        !entry.word ||
        !entry.code ||
        entry.section === 'blacklist' ||
        entry.section === 'deleted'
      ) {
        continue;
      }
      const code = entry.code.replaceAll(/['\s]+/g, '');
      if (!code) continue;
      let list = grouped.get(code);
      if (!list) {
        list = [];
        grouped.set(code, list);
      }
      list.push({ entry, origIdx: i });
    }
    const lines: string[] = [];
    for (const [code, bucket] of grouped) {
      if (bucket.length > 1) {
        bucket.sort((a, b) => {
          const ra = a.entry.rank ?? Number.POSITIVE_INFINITY;
          const rb = b.entry.rank ?? Number.POSITIVE_INFINITY;
          if (ra !== rb) return ra - rb;
          const fa = a.entry.frequency ?? -1;
          const fb = b.entry.frequency ?? -1;
          if (fa !== fb) return fb - fa;
          return a.origIdx - b.origIdx;
        });
      }
      lines.push(`${code} ${bucket.map((b) => b.entry.word).join(' ')}`);
    }
    return encodeTextLines(lines, options, jidianTxtFormat.meta.spec.ioDefaults);
  },
};
