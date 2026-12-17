import { startsWithBytes } from '../core/binary.ts';
import {
  exportScel,
  exportScelDocument,
  importScel,
  importScelDocument,
  SCEL_MAGIC,
} from '../core/codecs/scel-codec.ts';
import type { FormatPlugin } from '../core/types.ts';

export const sogouScelFormat: FormatPlugin = {
  meta: {
    id: 'sogou_scel',
    name: '搜狗细胞词库',
    ecosystem: 'sogou',
    category: 'pinyin',
    extensions: ['.scel'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L2',
    description: '搜狗拼音官方细胞词库二进制格式 (.scel，支持三分区解析、元数据回写与魔改 MD5)',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: {
        kind: 'syllable_pinyin',
        required: true,
        separator: "'",
        umlaut: 'u',
        syllableVocab: 'sogou413',
      },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: {
        importable: ['main', 'phrase', 'blacklist'],
        exportable: ['main', 'phrase', 'blacklist'],
      },
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    if (startsWithBytes(head, SCEL_MAGIC) && filename.toLowerCase().endsWith('.scel')) {
      return 0.98;
    }
    if (startsWithBytes(head, SCEL_MAGIC)) {
      return 0.9;
    }
    return 0;
  },
  import: importScel,
  export: exportScel,
  importDocument: (data) => importScelDocument(data, 'sogou_scel'),
  exportDocument: exportScelDocument,
};
