import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import {
  computeSectionStats,
  type DictDocMeta,
  type DictDocument,
  type FormatPlugin,
} from '../core/types.ts';

function parseRimeUserDbDocument(data: Uint8Array): DictDocument {
  const text = decodeTextAuto(data);
  const docMeta: DictDocMeta = { sourceFormatId: 'rime_userdb' };
  const entries: DictEntry[] = [];
  let deletedCount = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#@/db_name\t')) {
      docMeta.title = line.slice('#@/db_name\t'.length).trim() || undefined;
      continue;
    }
    if (line.startsWith('#')) continue;

    const parts = line.split('\t');
    if (parts.length < 2) continue;
    const rawCode = parts[0]!.trim();
    const word = parts[1]!.trim();
    if (!word) continue;

    let freq: number | undefined;
    let decay: number | undefined;
    let lastUsed: number | undefined;
    let isDeleted = false;
    let rawC: number | undefined;

    if (parts[2]) {
      const cMatch = /\bc=(-?\d+)/.exec(parts[2]);
      if (cMatch) {
        const cVal = Number.parseInt(cMatch[1]!, 10);
        rawC = cVal;
        if (cVal <= 0) {
          isDeleted = true;
          deletedCount++;
        } else {
          freq = cVal;
        }
      }
      const dMatch = /\bd=([\d.eE+-]+)/.exec(parts[2]);
      if (dMatch) {
        const dVal = Number.parseFloat(dMatch[1]!);
        if (Number.isFinite(dVal)) decay = dVal;
      }
      const tMatch = /\bt=(\d+)/.exec(parts[2]);
      if (tMatch) {
        const tVal = Number.parseInt(tMatch[1]!, 10);
        if (Number.isFinite(tVal) && tVal > 0) lastUsed = tVal;
      }
    }

    const isPinyin = /^[a-z]+(?:\s+[a-z]+)+$/i.test(rawCode);
    entries.push(
      createEntry(word, {
        code: rawCode,
        pinyin: isPinyin ? rawCode.toLowerCase().split(/\s+/) : undefined,
        frequency: freq,
        decay,
        lastUsed,
        weightHint: rawC,
        section: isDeleted ? 'deleted' : 'main',
        codeKind: isPinyin ? 'pinyin' : rawCode ? 'shape' : 'none',
      }),
    );
  }

  const notices: string[] = [];
  if (docMeta.title) notices.push(`用户库名：${docMeta.title}`);
  if (deletedCount > 0) notices.push(`含 ${deletedCount} 条已删除墓碑词条 (c<=0，可勾选恢复)`);

  return {
    entries,
    docMeta,
    sectionStats: computeSectionStats(entries),
    notices,
  };
}

function exportRimeUserDbDocument(
  doc: DictDocument,
  options?: Record<string, unknown>,
): Uint8Array {
  const dbName =
    (typeof options?.dictName === 'string' && options.dictName.trim()) ||
    doc.docMeta?.title?.trim() ||
    'dictx_userdb';
  const nowTick = Math.floor(Date.now() / 1000);

  const lines: string[] = [
    '# Rime user dictionary',
    `#@/db_name\t${dbName}`,
    '#@/db_type\tuserdb',
    '#@/rime_version\t1.11.2',
    `#@/tick\t${nowTick}`,
    '#@/user_id\tdictx',
  ];

  for (const e of doc.entries) {
    if (!e.word || e.section === 'blacklist') continue;
    const rawCode = e.code.trim() || (e.pinyin?.join(' ') ?? '');
    if (!rawCode) continue;
    const code = rawCode.replaceAll("'", ' ');
    const cVal =
      e.section === 'deleted'
        ? Math.min(0, e.weightHint ?? 0)
        : Math.max(1, Math.round(e.frequency ?? 1));
    const dVal = e.decay !== undefined ? Number(e.decay.toFixed(6)) : Math.max(1, cVal);
    const tVal = e.lastUsed && e.lastUsed > 0 ? e.lastUsed : nowTick;
    lines.push(`${code} \t${e.word}\tc=${cVal} d=${dVal} t=${tVal}`);
  }

  return encodeTextLines(lines, options);
}

/** Rime 用户词典快照 (.userdb.txt)：支持双向读写（rime_dict_manager -i）与已删墓碑词恢复 */
export const rimeUserDbFormat: FormatPlugin = {
  meta: {
    id: 'rime_userdb',
    name: 'Rime 用户词典 (UserDb)',
    ecosystem: 'rime',
    category: 'pinyin',
    extensions: ['.userdb.txt', '.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: 'Rime 用户词典快照 (.userdb.txt，双向读写，保留 c/d/t 与已删墓碑词)',
    spec: {
      paradigm: 'user_memory',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: ' ', umlaut: 'v' },
      orderSpec: {
        mechanism: 'user_decay',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main', 'deleted'], exportable: ['main', 'deleted'] },
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: false,
        supportsDeleteRecovery: true,
      },
    },
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('# Rime user dictionary') || sample.includes('#@/db_type\tuserdb')) {
      return 0.99;
    }
    const lower = filename.toLowerCase();
    const lines = sample
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .slice(0, 12);
    if (lines.length === 0) return 0;
    let matched = 0;
    for (const line of lines) {
      const parts = line.split('\t');
      if (parts.length >= 3 && /\bc=-?\d+/.test(parts[2]!)) matched++;
    }
    if (matched / lines.length >= 0.7) {
      return lower.includes('userdb') ? 0.98 : 0.93;
    }
    return 0;
  },
  async import(data) {
    // 兼容旧接口：默认过滤已删词条；完整墓碑通过 importDocument 保留
    return parseRimeUserDbDocument(data).entries.filter((e) => e.section !== 'deleted');
  },
  async importDocument(data) {
    return parseRimeUserDbDocument(data);
  },
  async export(entries, options) {
    return exportRimeUserDbDocument(
      { entries, docMeta: {}, sectionStats: computeSectionStats(entries), notices: [] },
      options,
    );
  },
  async exportDocument(doc, options) {
    return exportRimeUserDbDocument(doc, options);
  },
};
