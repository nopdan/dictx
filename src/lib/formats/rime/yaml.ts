import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import {
  computeSectionStats,
  type DictDocMeta,
  type DictDocument,
  type FormatPlugin,
} from '../core/types.ts';

type RimeColumnKey = 'text' | 'code' | 'weight' | 'stem';

interface ParsedRimeHeader {
  docMeta: DictDocMeta;
  columns: RimeColumnKey[];
  dataStartIdx: number;
}

function parseRimeHeader(lines: string[], sourceFormatId: string): ParsedRimeHeader {
  const docMeta: DictDocMeta = { sourceFormatId };
  let columns: RimeColumnKey[] = ['text', 'code', 'weight'];
  let dataStartIdx = 0;

  let endIdx = -1;
  for (let i = 0; i < Math.min(lines.length, 120); i++) {
    if (lines[i]!.trim() === '...') {
      endIdx = i;
      dataStartIdx = i + 1;
      break;
    }
  }

  if (endIdx > 0) {
    const headerLines = lines.slice(0, endIdx);
    const parsedColumns: RimeColumnKey[] = [];
    let inColumnsBlock = false;

    for (const raw of headerLines) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith('#') || trimmed === '---') {
        if (trimmed === '---') inColumnsBlock = false;
        continue;
      }

      if (inColumnsBlock) {
        const itemMatch = /^-\s*(text|code|weight|stem)\b/i.exec(trimmed);
        if (itemMatch) {
          parsedColumns.push(itemMatch[1]!.toLowerCase() as RimeColumnKey);
          continue;
        }
        inColumnsBlock = false;
      }

      const nameMatch = /^name\s*:\s*["']?([^"'\r\n#]+)["']?/i.exec(trimmed);
      if (nameMatch) {
        docMeta.title = nameMatch[1]!.trim();
        continue;
      }

      const verMatch = /^version\s*:\s*["']?([^"'\r\n#]+)["']?/i.exec(trimmed);
      if (verMatch) {
        docMeta.version = verMatch[1]!.trim();
        continue;
      }

      const sortMatch = /^sort\s*:\s*["']?(by_weight|original)["']?/i.exec(trimmed);
      if (sortMatch) {
        docMeta.sortMode = sortMatch[1]!.toLowerCase() as 'by_weight' | 'original';
        continue;
      }

      const inlineCols = /^columns\s*:\s*\[([^\]]+)\]/i.exec(trimmed);
      if (inlineCols) {
        const items = inlineCols[1]!
          .split(',')
          .map((s) =>
            s
              .trim()
              .replace(/^["']|["']$/g, '')
              .toLowerCase(),
          )
          .filter(
            (s): s is RimeColumnKey =>
              s === 'text' || s === 'code' || s === 'weight' || s === 'stem',
          );
        if (items.length > 0) {
          parsedColumns.push(...items);
        }
        continue;
      }

      if (/^columns\s*:\s*$/i.test(trimmed)) {
        inColumnsBlock = true;
      }
    }

    if (parsedColumns.length > 0) {
      columns = parsedColumns;
      docMeta.rimeColumns = [...parsedColumns];
    }
  }

  return { docMeta, columns, dataStartIdx };
}

function parseRimeDocument(
  data: Uint8Array,
  isPinyin: boolean,
  sourceFormatId: string,
): DictDocument {
  const text = decodeTextAuto(data);
  const lines = text.split(/\r?\n/);
  const { docMeta, columns, dataStartIdx } = parseRimeHeader(lines, sourceFormatId);

  const textCol = columns.indexOf('text');
  const codeCol = columns.indexOf('code');
  const weightCol = columns.indexOf('weight');
  const effectiveTextCol = Math.max(textCol, 0);

  const entries: DictEntry[] = [];
  let percentWeightCount = 0;

  for (let i = dataStartIdx; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');

    const word = parts[effectiveTextCol]?.trim() ?? '';
    if (!word) continue;

    const rawCode = codeCol >= 0 ? (parts[codeCol]?.trim() ?? '') : '';
    const rawFreq = weightCol >= 0 ? parts[weightCol]?.trim() : undefined;

    let freq: number | undefined;
    let flags: string[] | undefined;
    if (rawFreq) {
      if (rawFreq.endsWith('%')) {
        const pct = Number.parseFloat(rawFreq.slice(0, -1));
        if (Number.isFinite(pct) && pct > 0) {
          freq = Math.max(1, Math.round(pct * 100));
          flags = ['percentWeight'];
          percentWeightCount++;
        }
      } else {
        const parsed = Number.parseInt(rawFreq, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          freq = parsed;
        }
      }
    }

    if (isPinyin) {
      const syllables = rawCode ? rawCode.split(/[\s']+/).filter(Boolean) : undefined;
      entries.push(
        createEntry(word, {
          pinyin: syllables,
          code: syllables ? syllables.join(' ') : rawCode,
          frequency: freq,
          flags,
          codeKind: syllables?.length ? 'pinyin' : 'none',
        }),
      );
    } else {
      entries.push(
        createEntry(word, {
          code: rawCode,
          frequency: freq,
          flags,
          codeKind: rawCode ? 'shape' : 'none',
        }),
      );
    }
  }

  const notices: string[] = [];
  if (docMeta.title) notices.push(`词典名：${docMeta.title}`);
  if (docMeta.rimeColumns) notices.push(`YAML 列序：${docMeta.rimeColumns.join(' / ')}`);
  if (percentWeightCount > 0) notices.push(`含 ${percentWeightCount} 条百分比相对权重`);

  return {
    entries,
    docMeta,
    sectionStats: computeSectionStats(entries),
    notices,
  };
}

function exportRimeDocument(
  doc: DictDocument,
  isPinyin: boolean,
  options?: Record<string, unknown>,
): Uint8Array {
  const meta = doc.docMeta ?? {};
  const rawName =
    typeof options?.dictName === 'string' && options.dictName.trim()
      ? options.dictName
      : meta.title || (isPinyin ? 'dictx_pinyin' : 'dictx_wubi');
  const safeName =
    rawName
      .replace(/\.dict\.yaml$/i, '')
      .replace(/\.yaml$/i, '')
      .trim() || 'dictx_export';
  const version = meta.version?.trim() || '1.0';
  const sortMode =
    options?.sortMode === 'original' || options?.sortMode === 'by_weight'
      ? options.sortMode
      : (meta.sortMode ?? 'by_weight');
  const includeFreq = options?.includeFreq !== false;
  const freqScale =
    options?.freqScale === 'scale_100k' || options?.freqScale === 'scale_1m'
      ? options.freqScale
      : 'keep';

  const validEntries = doc.entries.filter(
    (e) => e.word && e.section !== 'blacklist' && e.section !== 'deleted',
  );

  // 可选词频尺度缩放（将词频平滑映射到目标上限，避免与雾凇/八股文量纲冲突）
  let scaleFactor = 1;
  if (includeFreq && freqScale !== 'keep') {
    let maxFreq = 0;
    for (const e of validEntries) {
      if (e.frequency && e.frequency > maxFreq) maxFreq = e.frequency;
    }
    const targetCap = freqScale === 'scale_1m' ? 1_000_000 : 100_000;
    if (maxFreq > 0) {
      scaleFactor = targetCap / maxFreq;
    }
  }

  const header = [
    '# Rime dictionary',
    '# encoding: utf-8',
    '# Generated by dictx',
    '---',
    `name: ${safeName}`,
    `version: "${version}"`,
    `sort: ${sortMode}`,
    '...',
    '',
  ];

  const lines: string[] = [...header];
  for (const entry of validEntries) {
    const rawCode = entry.code.trim();
    const code = isPinyin
      ? rawCode
        ? rawCode.replaceAll("'", ' ')
        : entry.pinyin && entry.pinyin.length > 0
          ? entry.pinyin.join(' ')
          : ''
      : rawCode;

    if (includeFreq && entry.frequency !== undefined && entry.frequency > 0) {
      const scaled =
        scaleFactor === 1
          ? Math.round(entry.frequency)
          : Math.max(1, Math.round(entry.frequency * scaleFactor));
      lines.push(`${entry.word}\t${code}\t${scaled}`);
    } else if (code) {
      lines.push(`${entry.word}\t${code}`);
    } else {
      lines.push(entry.word);
    }
  }
  return encodeTextLines(lines, options);
}

function sniffRime(head: Uint8Array, filename: string): { isRime: boolean; isPinyin: boolean } {
  const sample = decodeTextAuto(head.subarray(0, 4096));
  const lower = filename.toLowerCase();
  const hasYamlHeader =
    lower.endsWith('.dict.yaml') ||
    (sample.includes('---') && sample.includes('...') && sample.includes('name:'));
  if (!hasYamlHeader) return { isRime: false, isPinyin: false };

  const afterDot = sample.split('...')[1] ?? sample;
  const dataLines = afterDot
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .slice(0, 10);

  let spaceCodeCount = 0;
  for (const line of dataLines) {
    const parts = line.split('\t');
    const col0 = parts[0]?.trim() ?? '';
    const col1 = parts[1]?.trim() ?? '';
    if (col1.includes(' ') || col0.includes(' ')) spaceCodeCount++;
  }
  return {
    isRime: true,
    isPinyin: spaceCodeCount > 0 || lower.includes('pinyin'),
  };
}

export const rimePinyinFormat: FormatPlugin = {
  meta: {
    id: 'rime_pinyin',
    name: 'Rime 拼音词库',
    ecosystem: 'rime',
    category: 'pinyin',
    extensions: ['.dict.yaml'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L2',
    description: 'Rime / 中州韵拼音文本词库 (.dict.yaml，支持任意 columns 列序与元数据透传)',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: false, separator: ' ', umlaut: 'v' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const res = sniffRime(head, filename);
    if (!res.isRime) return 0;
    return res.isPinyin ? 0.96 : 0.65;
  },
  async import(data) {
    return parseRimeDocument(data, true, 'rime_pinyin').entries;
  },
  async importDocument(data) {
    return parseRimeDocument(data, true, 'rime_pinyin');
  },
  async export(entries, options) {
    return exportRimeDocument(
      { entries, docMeta: {}, sectionStats: computeSectionStats(entries), notices: [] },
      true,
      options,
    );
  },
  async exportDocument(doc, options) {
    return exportRimeDocument(doc, true, options);
  },
};

export const rimeWubiFormat: FormatPlugin = {
  meta: {
    id: 'rime_wubi',
    name: 'Rime 五笔/形码',
    ecosystem: 'rime',
    category: 'wubi',
    extensions: ['.dict.yaml'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L2',
    description: 'Rime / 中州韵五笔/形码文本词库 (.dict.yaml，支持任意 columns 列序与元数据透传)',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: true, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const res = sniffRime(head, filename);
    if (!res.isRime) return 0;
    return res.isPinyin ? 0.65 : 0.95;
  },
  async import(data) {
    return parseRimeDocument(data, false, 'rime_wubi').entries;
  },
  async importDocument(data) {
    return parseRimeDocument(data, false, 'rime_wubi');
  },
  async export(entries, options) {
    return exportRimeDocument(
      { entries, docMeta: {}, sectionStats: computeSectionStats(entries), notices: [] },
      false,
      options,
    );
  },
  async exportDocument(doc, options) {
    return exportRimeDocument(doc, false, options);
  },
};
