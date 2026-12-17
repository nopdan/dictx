import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { extractEntrySyllables, splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

const LOGCG_MAX_WEIGHT = 10000;

function freqToLogcgWeight(freq: number | undefined, weightHint?: number): number {
  if (weightHint !== undefined && Number.isFinite(weightHint) && weightHint >= 0) {
    return Math.round(weightHint);
  }
  if (!freq || freq <= 0) return 1000;
  const inv = Math.round((6 - Math.min(6, Math.log10(Math.max(1, freq)))) * 1000);
  return Math.max(0, Math.min(LOGCG_MAX_WEIGHT, inv));
}

/** 落格输入法扩展词库：词语<TAB>撇号拼音<TAB>倒序权重(0 最高) */
export const logcgTxtFormat: FormatPlugin = {
  meta: {
    id: 'logcg_txt',
    name: '落格输入法扩展词库',
    ecosystem: 'other',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description:
      'macOS / iOS 落格输入法扩展词库（词 <TAB> 撇号拼音 <TAB> 倒序权重，数字越小越靠前）',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'priority_asc',
        supportsFrequency: true,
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
    const lower = filename.toLowerCase();
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 8192)))
      .filter((l) => !l.startsWith('#'))
      .slice(0, 20);
    if (lines.length === 0) return 0;
    let matched = 0;
    let hasZeroWeight = false;
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length >= 2 &&
        parts.length <= 3 &&
        /^[a-z]+(?:'[a-z]+)+$/i.test(parts[1]!.trim())
      ) {
        matched++;
        if (parts[2]?.trim() === '0') hasZeroWeight = true;
      }
    }
    if (matched / lines.length >= 0.7) {
      if (lower.includes('logcg') || lower.includes('落格')) return 0.96;
      if (hasZeroWeight) return 0.78;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('\t');
      if (parts.length < 2) continue;
      const word = parts[0]!.trim();
      const rawPy = parts[1]!.trim().toLowerCase();
      const syllables = rawPy.split("'").filter(Boolean);
      if (!word || syllables.length === 0) continue;

      const rawW = parts[2] !== undefined ? Number(parts[2].trim()) : undefined;
      const weightHint =
        rawW !== undefined && Number.isFinite(rawW) && rawW >= 0 ? rawW : undefined;
      const frequency =
        weightHint !== undefined
          ? Math.max(1, Math.round(10 ** Math.max(0, 6 - weightHint / 1000)))
          : undefined;

      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency,
          weightHint,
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
      const py = syls.map((s) => s.toLowerCase().replaceAll('ü', 'v')).join("'");
      const w = freqToLogcgWeight(e.frequency, e.weightHint);
      lines.push(`${e.word.replaceAll(/[\t\r\n]/g, '')}\t${py}\t${w}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-8',
      lineEnding: '\n',
      ...options,
    });
  },
};
