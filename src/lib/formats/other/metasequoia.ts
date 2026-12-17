import { createEntry, type DictEntry, toRunes } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { extractEntrySyllables, normalizeSyllableV, splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 水杉输入法全拼词库 (UTF-8 BOM)：词语<TAB>全拼<TAB>权重 */
export const metasequoiaTxtFormat: FormatPlugin = {
  meta: {
    id: 'metasequoia_txt',
    name: '水杉输入法（全拼）',
    ecosystem: 'other',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description:
      '水杉输入法全拼词库 (UTF-8 BOM，词语 <TAB> 撇号全拼 <TAB> 权重，自动过滤字数与音节不符词条)',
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
      ioDefaults: { encoding: 'utf-8-bom', lineEnding: '\n' },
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
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length >= 2 &&
        parts.length <= 3 &&
        /^[a-z]+(?:'[a-z]+)*$/i.test(parts[1]!.trim())
      ) {
        matched++;
      }
    }
    if (
      matched / lines.length >= 0.7 &&
      (lower.includes('sspy') || lower.includes('水杉') || lower.includes('metasequoia'))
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
      if (!line || line.startsWith('#')) continue;
      const parts = line.split('\t');
      if (parts.length !== 2 && parts.length !== 3) continue;
      const word = parts[0]!.trim();
      const syllables = parts[1]!
        .trim()
        .toLowerCase()
        .split("'")
        .map((s) => s.trim())
        .filter(Boolean);
      if (!word || syllables.length === 0) continue;
      const rawFreq = parts.length === 3 ? Number.parseInt(parts[2]!.trim(), 10) : 0;
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables.join("'"),
          frequency: Number.isFinite(rawFreq) && rawFreq > 0 ? rawFreq : undefined,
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
      if (/[\t\r\n]/.test(e.word)) continue;
      const rawSyls = extractEntrySyllables(e);
      if (rawSyls.length === 0) continue;

      const syls: string[] = [];
      let ok = true;
      for (const raw of rawSyls) {
        const s = normalizeSyllableV(raw);
        if (!s || !/^[a-z]+$/.test(s)) {
          ok = false;
          break;
        }
        syls.push(s);
      }
      if (!ok || toRunes(e.word).length !== syls.length) continue;

      const weight = e.frequency && e.frequency > 1 ? Math.round(e.frequency) : 100;
      lines.push(`${e.word}\t${syls.join("'")}\t${weight}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-8-bom',
      lineEnding: '\n',
      ...options,
    });
  },
};
