import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 搜狗拼音文本：'pin'yin 词条 */
export const sogouTxtFormat: FormatPlugin = {
  meta: {
    id: 'sogou_txt',
    name: '搜狗拼音文本',
    ecosystem: 'sogou',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: "搜狗拼音导出文本格式（'pin'yin 词条）",
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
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
  sniff(head) {
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 8192))).slice(0, 20);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^'[a-z']+[\s\t]+\S+/.test(line)) matched++;
    }
    return matched / lines.length >= 0.7 ? 0.92 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const match = /^'?([a-zA-Z']+)[\s\t]+(.+)$/.exec(line);
      if (!match) continue;
      const syllables = match[1]!.split("'").filter(Boolean);
      const word = match[2]!.trim();
      if (word) {
        entries.push(
          createEntry(word, {
            pinyin: syllables,
            code: syllables.join("'"),
            codeKind: 'pinyin',
          }),
        );
      }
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
      lines.push(`'${py} ${e.word}`);
    }
    return encodeTextLines(lines, options, sogouTxtFormat.meta.spec.ioDefaults);
  },
};
