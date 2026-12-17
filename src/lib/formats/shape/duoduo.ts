import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import { computeSectionStats, type FormatPlugin } from '../core/types.ts';

/** 多多生成器码表：词<TAB>编码[<TAB>词频] */
export const duoduoTxtFormat: FormatPlugin = {
  meta: {
    id: 'duoduo_txt',
    name: '多多生成器码表',
    ecosystem: 'shape',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '通用 `词条 <TAB> 编码 [<TAB> 词频]` 格式（兼容多多与常规 Tab 词库）',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: false, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: true,
        supportsRank: false,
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
  sniff(head, filename) {
    const lines = splitNonEmptyLines(decodeTextAuto(head.subarray(0, 4096)))
      .filter((l) => !l.startsWith('#') && !l.startsWith(';'))
      .slice(0, 15);
    if (lines.length === 0) return 0;
    let tabMatched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length < 2 || parts.length > 4) continue;
      const col0 = parts[0]!.trim();
      const col1 = parts[1]!.trim();
      if (!col0 || !col1) continue;
      if (/^[a-z]{1,6}$/.test(col0) && /[\p{Script=Han}]/u.test(col1)) continue;
      if (/^[a-zA-Z0-9;.,/'\s-]+$/.test(col1)) {
        tabMatched++;
      }
    }
    if (tabMatched / lines.length >= 0.7) {
      return filename.toLowerCase().includes('duoduo') ? 0.92 : 0.8;
    }
    return 0;
  },
  async import(data) {
    return (await duoduoTxtFormat.importDocument!(data)).entries;
  },
  async importDocument(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    let cmdCount = 0;
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      if (line.startsWith('$ddcmd')) {
        cmdCount++;
        continue;
      }
      const parts = line.split('\t');
      const word = parts[0]?.trim() ?? '';
      const code = parts[1]?.trim() ?? '';
      const rawFreq = parts[2]?.trim();
      const freq = rawFreq ? Number.parseInt(rawFreq, 10) : undefined;
      if (!word) continue;
      const isSpacedPinyin = /^[a-z]+(?:\s+[a-z]+)+$/i.test(code);
      entries.push(
        createEntry(word, {
          code,
          pinyin: isSpacedPinyin ? code.toLowerCase().split(/\s+/) : undefined,
          frequency: Number.isFinite(freq) ? freq : undefined,
          codeKind: isSpacedPinyin ? 'pinyin' : code ? 'shape' : 'none',
        }),
      );
    }
    const notices = cmdCount > 0 ? [`已跳过 ${cmdCount} 条 $ddcmd 多多命令词`] : [];
    return {
      entries,
      docMeta: { sourceFormatId: 'duoduo_txt' },
      sectionStats: computeSectionStats(entries),
      notices,
    };
  },
  async export(entries, options) {
    const includeFreq = options?.includeFreq === true;
    const lines = entries
      .filter((e) => e.word && e.section !== 'blacklist' && e.section !== 'deleted')
      .map((e) => {
        if (!e.code) return e.word;
        if (includeFreq && e.frequency !== undefined && e.frequency > 0) {
          return `${e.word}\t${e.code}\t${Math.round(e.frequency)}`;
        }
        return `${e.word}\t${e.code}`;
      });
    return encodeTextLines(lines, options, duoduoTxtFormat.meta.spec.ioDefaults);
  },
};
