import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 谷歌拼音文本：词条<TAB>词频<TAB>pin yin */
export const googlePinyinTxtFormat: FormatPlugin = {
  meta: {
    id: 'google_pinyin_txt',
    name: '谷歌拼音文本',
    ecosystem: 'google',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '谷歌拼音导入导出文本格式（词条 <TAB> 词频 <TAB> pin yin）',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: ' ', umlaut: 'v' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8-bom', lineEnding: '\r\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 4096)))
      .filter((l) => !l.startsWith('#') && !l.startsWith(';'))
      .slice(0, 15);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (
        parts.length === 3 &&
        /^\d+$/.test(parts[1]!.trim()) &&
        /^[a-z]+(?:\s+[a-z]+)*$/i.test(parts[2]!.trim())
      ) {
        matched++;
      }
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().includes('google') ? 0.96 : 0.89;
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
      if (parts.length < 3) continue;
      const word = parts[0]!.trim();
      const freq = Number.parseInt(parts[1]!.trim(), 10);
      const py = parts[2]!.trim();
      if (!word) continue;
      const syllables = py ? py.split(/\s+/).filter(Boolean) : undefined;
      entries.push(
        createEntry(word, {
          code: syllables ? syllables.join(' ') : py,
          pinyin: syllables,
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: syllables?.length ? 'pinyin' : 'none',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word) continue;
      const rawCode = e.code.trim();
      const py = rawCode ? rawCode.replaceAll("'", ' ') : (e.pinyin?.join(' ') ?? '');
      if (!py) continue;
      lines.push(`${e.word}\t${e.frequency ?? 1}\t${py}`);
    }
    return encodeTextLines(lines, options, googlePinyinTxtFormat.meta.spec.ioDefaults);
  },
};
