import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';

/** QQ 输入法自定义短语（.ini, UTF-16LE）：编码=候位,词语 */
export const qqPhraseFormat: FormatPlugin = {
  meta: {
    id: 'qq_phrase',
    name: 'QQ 自定义短语',
    ecosystem: 'qq',
    category: 'phrase',
    extensions: ['.ini', '.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description:
      'QQ 输入法自定义短语格式 (UTF-16LE .ini，行格式「编码=候位,词语」，跳过 $[...] 符号集)',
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
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 8192)))
      .filter((l) => !l.startsWith(';') && !l.startsWith('#'))
      .slice(0, 20);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      if (/^[a-zA-Z0-9_-]+=\d+,.+$/.test(line)) matched++;
    }
    if (matched / lines.length >= 0.7) {
      return filename.toLowerCase().endsWith('.ini') ? 0.96 : 0.92;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const code = line.slice(0, eq).trim();
      if (!code) continue;

      const rest = line.slice(eq + 1);
      if (rest.startsWith('$[')) continue;

      const comma = rest.indexOf(',');
      if (comma <= 0) continue;
      const rank = Number.parseInt(rest.slice(0, comma), 10);
      if (!Number.isFinite(rank) || rank < 0) continue;
      const word = rest.slice(comma + 1);
      if (!word) continue;

      const isCompactPinyin = /^[a-z]+$/i.test(code) && /[\p{Script=Han}]/u.test(word);
      entries.push(
        createEntry(word, {
          code,
          rank: rank || 1,
          codeKind: isCompactPinyin ? 'compact_pinyin' : 'shortcut',
        }),
      );
    }
    return entries;
  },
  async export(entries, options) {
    const positions = new Map<string, number>();
    const lines: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const code = e.code.trim().replaceAll(/['\s]+/g, '');
      if (!code) continue;
      const nextPos = (positions.get(code) ?? 0) + 1;
      positions.set(code, nextPos);
      const rank = e.rank && e.rank > 0 ? e.rank : nextPos;
      lines.push(`${code}=${rank},${e.word.replaceAll(/\r?\n/g, ' ')}`);
    }
    return encodeTextLines(lines, {
      encoding: 'utf-16le',
      lineEnding: '\r\n',
      ...options,
    });
  },
};
