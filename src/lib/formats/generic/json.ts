import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeTextAuto, encodeUtf8 } from '../core/binary.ts';
import { DEFAULT_FORMAT_SPEC, type FormatPlugin } from '../core/types.ts';

/** JSON 格式 */
export const jsonFormat: FormatPlugin = {
  meta: {
    id: 'json',
    name: 'JSON 数据',
    ecosystem: 'generic',
    category: 'generic',
    extensions: ['.json'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: '结构化 JSON 词条数组 (.json)',
    spec: {
      ...DEFAULT_FORMAT_SPEC,
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: true,
        supportsDeleteRecovery: true,
      },
    },
  },
  sniff(head, filename) {
    if (filename.toLowerCase().endsWith('.json')) return 0.95;
    const trimmed = decodeTextAuto(head.subarray(0, 64)).trimStart();
    return trimmed.startsWith('[') ? 0.7 : 0;
  },
  async import(data) {
    const parsed: unknown = JSON.parse(decodeTextAuto(data));
    if (!Array.isArray(parsed)) {
      throw new Error('JSON 词库必须是数组');
    }
    const entries: DictEntry[] = [];
    for (const item of parsed) {
      if (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { word?: unknown }).word === 'string'
      ) {
        const obj = item as Partial<DictEntry> & { word: string };
        entries.push(createEntry(obj.word, obj));
      }
    }
    return entries;
  },
  async export(entries) {
    return encodeUtf8(`${JSON.stringify(entries, null, 2)}\n`);
  },
};
