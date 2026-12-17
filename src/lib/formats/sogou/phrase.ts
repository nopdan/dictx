import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** 搜狗 / 通用用户自定义短语：code,rank=word（兼容 word,code,rank） */
export const sogouPhraseFormat: FormatPlugin = {
  meta: {
    id: 'sogou_phrase',
    name: '搜狗 / 通用自定义短语',
    ecosystem: 'sogou',
    category: 'phrase',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '搜狗与通用自定义短语文本格式（编码,候位=短语，兼容 词语,编码,候位）',
    spec: {
      paradigm: 'phrase_trigger',
      codeSpec: {
        kind: 'shortcut',
        required: true,
        separator: '',
        umlaut: 'v',
        allowedCodePattern: '^[^,=\\s]+$',
      },
      orderSpec: {
        mechanism: 'rank_asc',
        supportsFrequency: false,
        supportsRank: true,
        maxRank: 9,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\r\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head) {
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 8192)))
      .filter((l) => !l.startsWith(';') && !l.startsWith('#'))
      .slice(0, 20);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (
        /^[a-zA-Z0-9]+,\d+=.+/.test(line) ||
        /^[a-zA-Z0-9]+=.+/.test(line) ||
        /^[^,\t]+,[a-zA-Z0-9]+,\d+$/.test(line)
      ) {
        matched++;
      }
    }
    return matched / lines.length >= 0.7 ? 0.94 : 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const eqRankMatch = /^([^,=]+),(\d+)=(.+)$/.exec(line);
      if (eqRankMatch) {
        entries.push(
          createEntry(eqRankMatch[3]!, {
            code: eqRankMatch[1]!.trim(),
            rank: Number.parseInt(eqRankMatch[2]!, 10),
            codeKind: 'shape',
          }),
        );
        continue;
      }
      const eqSimpleMatch = /^([a-zA-Z0-9]+)=(.+)$/.exec(line);
      if (eqSimpleMatch) {
        entries.push(
          createEntry(eqSimpleMatch[2]!, {
            code: eqSimpleMatch[1]!.trim(),
            rank: 1,
            codeKind: 'shape',
          }),
        );
        continue;
      }
      const csvPhraseMatch = /^([^,]+),([a-zA-Z0-9]+),(\d+)$/.exec(line);
      if (csvPhraseMatch) {
        entries.push(
          createEntry(csvPhraseMatch[1]!, {
            code: csvPhraseMatch[2]!.trim(),
            rank: Number.parseInt(csvPhraseMatch[3]!, 10),
            codeKind: 'shape',
          }),
        );
      }
    }
    return entries;
  },
  async export(entries, options) {
    const style =
      options?.phraseStyle === 'word_code_rank' ? 'word_code_rank' : 'code_rank_eq_word';
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || !e.code) continue;
      const rank = e.rank ?? 1;
      if (style === 'word_code_rank') {
        lines.push(`${e.word},${e.code},${rank}`);
      } else {
        lines.push(`${e.code},${rank}=${e.word}`);
      }
    }
    return encodeTextLines(lines, options, sogouPhraseFormat.meta.spec.ioDefaults);
  },
};
