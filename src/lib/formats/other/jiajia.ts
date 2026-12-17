import { createEntry, type DictEntry, toRunes } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

function isAsciiLetter(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

/** 拼音加加格式：中zhong国guo 或 词条=编码 */
export const jiajiaTxtFormat: FormatPlugin = {
  meta: {
    id: 'jiajia_txt',
    name: '拼音加加',
    ecosystem: 'other',
    category: 'pinyin',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '拼音加加交错注音文本格式（如：中zhong国guo）',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: '', umlaut: 'v' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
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
    const sample = decodeTextAuto(head.subarray(0, 4096));
    const lines = sample
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith(';'))
      .slice(0, 12);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/[\p{Script=Han}][a-z]{1,6}(?:[\p{Script=Han}]|$)/u.test(line)) {
        matched++;
      }
    }
    const ratio = matched / lines.length;
    if (ratio >= 0.5) return filename.toLowerCase().includes('jiajia') ? 0.96 : 0.9;
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];

    for (const rawLine of text.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (!trimmed || trimmed.startsWith(';')) continue;

      const runes = toRunes(trimmed);
      const wordChars: string[] = [];
      const pinyin: string[] = [];

      let i = 0;
      while (i < runes.length) {
        const ch = runes[i]!;
        wordChars.push(ch);
        i++;
        let py = '';
        while (i < runes.length && isAsciiLetter(runes[i]!)) {
          py += runes[i]!;
          i++;
        }
        if (py) pinyin.push(py.toLowerCase());
      }

      const word = wordChars.join('');
      if (word) {
        entries.push(
          createEntry(word, {
            pinyin: pinyin.length > 0 ? pinyin : undefined,
            code: pinyin.join("'"),
            codeKind: pinyin.length > 0 ? 'pinyin' : 'none',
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
      const runes = toRunes(e.word);
      const rawCode = e.code.trim();
      const pys = rawCode ? rawCode.split(/['\s]+/).filter(Boolean) : (e.pinyin ?? []);
      if (pys.length === runes.length) {
        let line = '';
        for (let i = 0; i < runes.length; i++) {
          line += `${runes[i]}${pys[i]}`;
        }
        lines.push(line);
      } else {
        lines.push(e.word);
      }
    }
    return encodeTextLines(lines, options, jiajiaTxtFormat.meta.spec.ioDefaults);
  },
};
