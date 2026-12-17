import { unzipSync, zipSync } from 'fflate';
import { createEntry, type DictEntry } from '../../core/types.ts';
import {
  decodeTextAuto,
  encodeUtf8,
  isLevelDbZipEntryName,
  scanZipEntryNames,
  startsWithBytes,
} from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

export const gboardZipFormat: FormatPlugin = {
  meta: {
    id: 'gboard_zip',
    name: 'Gboard 个人字典',
    ecosystem: 'google',
    category: 'pinyin',
    extensions: ['.zip'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L2',
    description: 'Google Gboard 个人字典压缩包 (.zip，保留逐条语言标签与连写拼音语义)',
    spec: {
      paradigm: 'phrase_trigger',
      codeSpec: { kind: 'compact_pinyin', required: true, separator: '', umlaut: 'v' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: true,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    if (!startsWithBytes(head, ZIP_MAGIC)) return 0;
    const entryNames = scanZipEntryNames(head);
    if (entryNames.some(isLevelDbZipEntryName)) return 0;
    if (
      entryNames.some(
        (n) => n === 'dictionary.txt' || n.endsWith('/dictionary.txt') || n.endsWith('.txt'),
      )
    ) {
      return 0.98;
    }
    return filename.toLowerCase().endsWith('.zip') ? 0.65 : 0.5;
  },
  async import(data) {
    const files = unzipSync(data);
    const dictKey =
      Object.keys(files).find((k) => k === 'dictionary.txt' || k.endsWith('/dictionary.txt')) ??
      Object.keys(files).find((k) => k.toLowerCase().endsWith('.txt'));
    const dictBytes = dictKey ? files[dictKey] : undefined;
    if (!dictBytes) {
      throw new Error('Gboard 压缩包中未找到 dictionary.txt');
    }

    const text = decodeTextAuto(dictBytes).replace(/^\uFEFF/, '');
    const rawLines = text.split(/\r?\n/);
    const hasHeader = rawLines.some((l) => l.trim().startsWith('# Gboard Dictionary'));
    const entries: DictEntry[] = [];
    let started = !hasHeader;

    for (const rawLine of rawLines) {
      const line = rawLine.trimEnd();
      if (line.trim().startsWith('# Gboard Dictionary')) {
        started = true;
        continue;
      }
      if (!started || !line || line.startsWith('#')) continue;

      const parts = line.split('\t');
      if (parts.length < 2) continue;
      const code = parts[0]?.trim() ?? '';
      const word = parts[1]?.trim() ?? '';
      const locale = parts[2]?.trim() ?? '';
      if (!word) continue;

      // zh-CN / zh-TW 下纯字母无空格编码标记为 compact_pinyin，供跨转 Rime/搜狗 时智能切分音节
      const isZhLocale = locale === 'zh-CN' || locale === 'zh-TW' || !locale;
      const isCompactPinyin =
        isZhLocale && /^[a-z]+$/i.test(code) && /[\p{Script=Han}]/u.test(word);

      entries.push(
        createEntry(word, {
          code,
          locale: locale || undefined,
          codeKind: isCompactPinyin ? 'compact_pinyin' : code ? 'shortcut' : 'none',
        }),
      );
    }

    return entries;
  },
  async export(entries, options) {
    const localeMode = options?.localeMode === 'override' ? 'override' : 'preserve';
    const fallbackLocale = typeof options?.locale === 'string' ? options.locale : 'zh-CN';

    // 同码内按 rank 升序 -> frequency 降序稳定排列，确保 Gboard 行序即期望候选序
    const indexed = entries
      .map((e, origIdx) => {
        if (!e.word || e.section === 'blacklist' || e.section === 'deleted') return null;
        const code = e.code.replaceAll(/['\s]+/g, '');
        if (!code) return null;
        return { entry: e, code, origIdx };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const byCode = new Map<string, typeof indexed>();
    const codeOrder: string[] = [];
    for (const item of indexed) {
      let bucket = byCode.get(item.code);
      if (!bucket) {
        bucket = [];
        byCode.set(item.code, bucket);
        codeOrder.push(item.code);
      }
      bucket.push(item);
    }

    const lines = ['# Gboard Dictionary version:1'];
    for (const code of codeOrder) {
      const bucket = byCode.get(code)!;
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
      for (const { entry } of bucket) {
        let locale = fallbackLocale;
        if (localeMode === 'preserve' && entry.locale) {
          locale = entry.locale;
        } else if (fallbackLocale === 'auto') {
          locale = /[\p{Script=Han}]/u.test(entry.word) ? 'zh-CN' : '';
        }
        lines.push(`${code}\t${entry.word}\t${locale}`);
      }
    }

    const payload = encodeUtf8(`${lines.join('\n')}\n`);
    return zipSync({ 'dictionary.txt': payload });
  },
};
