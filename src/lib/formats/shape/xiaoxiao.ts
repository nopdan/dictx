import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import { splitNonEmptyLines } from '../core/text.ts';
import { computeSectionStats, type DictDocument, type FormatPlugin } from '../core/types.ts';

/** 小小输入法码表：编码 词1 词2... */
export const xiaoxiaoTxtFormat: FormatPlugin = {
  meta: {
    id: 'xiaoxiao_txt',
    name: '小小输入法码表',
    ecosystem: 'shape',
    category: 'wubi',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '小小输入法 (Yong) 纯文本码表（支持 [DATA] 标记，编码 词1 词2...）',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: true, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
        supportsRank: true,
        requiresCodeSort: false,
      },
      wordSpec: { forbidWhitespace: true },
      ioDefaults: { encoding: 'utf-8-bom', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('[DATA]') && sample.includes('encode=')) return 0.96;
    const lower = filename.toLowerCase();
    if (lower.includes('xiaoxiao') || lower.includes('yong')) {
      const lines = splitNonEmptyLines(sample)
        .filter((l) => !l.startsWith('#') && !l.startsWith(';'))
        .slice(0, 15);
      if (lines.length > 0 && lines.every((l) => /^[a-zA-Z0-9;.,/]+\s+\S+/.test(l))) {
        return 0.9;
      }
    }
    return 0;
  },
  async import(data) {
    return (await xiaoxiaoTxtFormat.importDocument!(data)).entries;
  },
  async importDocument(data): Promise<DictDocument> {
    const text = decodeTextAuto(data);
    const rawLines = text.split(/\r?\n/);
    const dataIdx = rawLines.findIndex((l) => l.trim().toUpperCase() === '[DATA]');
    const startIdx = dataIdx >= 0 ? dataIdx + 1 : 0;
    const customHeader = dataIdx >= 0 ? rawLines.slice(0, dataIdx + 1).join('\n') : undefined;
    const entries: DictEntry[] = [];
    for (let i = startIdx; i < rawLines.length; i++) {
      const line = rawLines[i]!.trim();
      if (!line || line.startsWith('#') || line.startsWith(';')) continue;
      const parts = line.split(/\s+/);
      if (parts.length < 2) continue;
      const code = parts[0]!;
      let rank = 0;
      for (let j = 1; j < parts.length; j++) {
        const word = parts[j]!;
        if (word) {
          rank++;
          entries.push(createEntry(word, { code, rank, codeKind: 'shape' }));
        }
      }
    }
    return {
      entries,
      docMeta: { sourceFormatId: 'xiaoxiao_txt', customHeader },
      sectionStats: computeSectionStats(entries),
      notices: customHeader ? ['已保留 [DATA] 前配置头，导出小小码表时自动回写'] : [],
    };
  },
  async export(entries, options) {
    return xiaoxiaoTxtFormat.exportDocument!(
      { entries, docMeta: {}, sectionStats: computeSectionStats(entries), notices: [] },
      options,
    );
  },
  async exportDocument(doc, options) {
    const grouped = new Map<string, Array<{ entry: DictEntry; origIdx: number }>>();
    for (let i = 0; i < doc.entries.length; i++) {
      const e = doc.entries[i]!;
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const code = e.code.replaceAll(/['\s]+/g, '');
      if (!code) continue;
      let list = grouped.get(code);
      if (!list) {
        list = [];
        grouped.set(code, list);
      }
      list.push({ entry: e, origIdx: i });
    }
    const lines: string[] = [];
    if (doc.docMeta?.sourceFormatId === 'xiaoxiao_txt' && doc.docMeta.customHeader) {
      lines.push(...doc.docMeta.customHeader.split(/\r?\n/));
    }
    for (const [code, bucket] of grouped) {
      if (bucket.length > 1) {
        bucket.sort((a, b) => {
          const ra = a.entry.rank ?? Number.POSITIVE_INFINITY;
          const rb = b.entry.rank ?? Number.POSITIVE_INFINITY;
          if (ra !== rb) return ra - rb;
          const fa = a.entry.frequency ?? -1;
          const fb = b.entry.frequency ?? -1;
          if (fa !== fb) return fb - fa;
          return a.origIdx - b.origIdx;
        });
      }
      lines.push(`${code} ${bucket.map((b) => b.entry.word).join(' ')}`);
    }
    return encodeTextLines(lines, options, xiaoxiaoTxtFormat.meta.spec.ioDefaults);
  },
};
