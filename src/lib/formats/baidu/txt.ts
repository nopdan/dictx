import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 百度拼音文本：词条<TAB>pin'yin<TAB>词频 */
export const baiduTxtFormat: FormatPlugin = {
  meta: {
    id: 'baidu_txt',
    name: '百度拼音文本',
    ecosystem: 'baidu',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: "百度拼音文本格式（词条 <TAB> pin'yin <TAB> 词频）",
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
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 8192))).slice(0, 20);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length >= 2 && /[a-z]+'[a-z]+/.test(parts[1]!.trim())) {
        matched++;
      }
    }
    if (matched / lines.length >= 0.5) {
      return filename.toLowerCase().includes('baidu') ? 0.95 : 0.88;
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
      const word = parts[0]?.trim() ?? '';
      const rawPy = (parts[1]?.trim() ?? '').replace(/^'+|'+$/g, '');
      const freq = parts[2] ? Number.parseInt(parts[2].trim(), 10) : undefined;
      if (!word) continue;
      const syllables = rawPy ? rawPy.split("'").filter(Boolean) : undefined;
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables ? syllables.join("'") : rawPy,
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: syllables?.length ? 'pinyin' : 'none',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const trailingApostrophe = options?.trailingApostrophe !== false;
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word) continue;
      const rawCode = e.code.trim();
      const basePy = (
        rawCode ? rawCode.replaceAll(/\s+/g, "'") : (e.pinyin?.join("'") ?? '')
      ).replace(/^'+|'+$/g, '');
      const py = basePy && trailingApostrophe ? `${basePy}'` : basePy;
      const freq = e.frequency ?? 1;
      lines.push(`${e.word}\t${py}\t${freq}`);
    }
    return encodeTextLines(lines, options, baiduTxtFormat.meta.spec.ioDefaults);
  },
};
