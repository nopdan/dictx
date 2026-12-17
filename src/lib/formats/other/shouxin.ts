import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { extractEntrySyllables, splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 手心输入法纯文本词库 (UTF-16LE)：词语<TAB>撇号拼音<TAB>词频 */
export const shouxinTxtFormat: FormatPlugin = {
  meta: {
    id: 'shouxin_txt',
    name: '手心输入法',
    ecosystem: 'other',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: '手心输入法纯文本词库 (UTF-16LE，词语 <TAB> 撇号拼音 <TAB> 词频)',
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
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 8192))).slice(0, 20);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length >= 3 &&
        /^[a-z]+(?:'[a-z]+)*$/i.test(parts[1]!.trim()) &&
        /^\d+$/.test(parts[2]!.trim())
      ) {
        matched++;
      }
    }
    if (
      matched / lines.length >= 0.7 &&
      (lower.includes('shouxin') || lower.includes('sxpy') || lower.includes('手心'))
    ) {
      return 0.96;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const word = parts[0]!.trim();
      const syllables = parts[1]!.trim().toLowerCase().split("'").filter(Boolean);
      const freq = Number.parseInt(parts[2]!.trim(), 10);
      if (!word || syllables.length === 0) continue;
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency: Number.isFinite(freq) && freq > 0 ? freq : undefined,
          codeKind: 'pinyin',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const syls = extractEntrySyllables(e);
      if (syls.length === 0) continue;
      const freq = e.frequency && e.frequency > 0 ? Math.round(e.frequency) : 1;
      lines.push(`${e.word.replaceAll(/[\t\r\n]/g, '')}\t${syls.join("'")}\t${freq}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-16le',
      lineEnding: '\r\n',
      ...options,
    });
  },
};
