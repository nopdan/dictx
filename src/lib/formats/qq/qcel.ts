import { startsWithBytes } from '../core/binary.ts';
import {
  exportScel,
  exportScelDocument,
  importScel,
  importScelDocument,
  SCEL_MAGIC,
} from '../core/codecs/scel-codec.ts';
import type { FormatPlugin } from '../core/types.ts';

export const qqQcelFormat: FormatPlugin = {
  meta: {
    id: 'qq_qcel',
    name: 'QQ 拼音细胞词库',
    ecosystem: 'qq',
    category: 'pinyin',
    extensions: ['.qcel'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: 'QQ 拼音 v6 以上细胞词库二进制格式 (.qcel)',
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
    if (startsWithBytes(head, SCEL_MAGIC) && filename.toLowerCase().endsWith('.qcel')) {
      return 0.99;
    }
    return 0;
  },
  import: importScel,
  export: (entries, options) => exportScel(entries, { ...options, variant: 'qcel' }),
  importDocument: (data) => importScelDocument(data, 'qq_qcel'),
  exportDocument: (doc, options) => exportScelDocument(doc, { ...options, variant: 'qcel' }),
};
