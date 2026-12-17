import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** QQ 拼音文本：pin'yin 词条 词频 */
export const qqTxtFormat: FormatPlugin = {
  meta: {
    id: 'qq_txt',
    name: 'QQ 拼音文本',
    ecosystem: 'qq',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: "QQ 拼音文本词库（pin'yin 词条 词频）",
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
      if (/^[a-z]+(?:'[a-z]+)+\s+\S+/.test(line)) matched++;
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().includes('qq') ? 0.94 : 0.86;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const rawPy = parts[0]!;
      const word = parts[1]!;
      const freq = parts[2] ? Number.parseInt(parts[2], 10) : undefined;
      const pinyin = rawPy.split("'").filter(Boolean);
      entries.push(
        createEntry(word, {
          pinyin,
          code: rawPy,
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: 'pinyin',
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
      const py = rawCode ? rawCode.replaceAll(/\s+/g, "'") : (e.pinyin?.join("'") ?? '');
      if (!py) continue;
      lines.push(`${py} ${e.word} ${e.frequency ?? 1}`);
    }
    return encodeTextLines(lines, options, qqTxtFormat.meta.spec.ioDefaults);
  },
};
