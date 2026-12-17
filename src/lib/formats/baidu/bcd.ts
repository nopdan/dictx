import { startsWithAscii } from '../core/binary.ts';
import {
  BDICT_MAGIC_ASCII,
  exportBaiduBcdDocument,
  importBaiduBdict,
  importBaiduBdictDocument,
} from '../core/codecs/bdict-codec.ts';
import type { FormatPlugin } from '../core/types.ts';

export const baiduBcdFormat: FormatPlugin = {
  meta: {
    id: 'baidu_bcd',
    name: '百度分类词库（手机）',
    ecosystem: 'baidu',
    category: 'pinyin',
    extensions: ['.bcd'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: '百度手机输入法分类词库二进制格式 (.bcd，支持双向读写，避免手机端导入大 txt 截断)',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'u' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: { importable: ['main', 'english', 'mixed'], exportable: ['main', 'mixed'] },
      capabilities: {
        supportsDocMeta: true,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    if (!startsWithAscii(head, BDICT_MAGIC_ASCII)) return 0;
    return filename.toLowerCase().endsWith('.bcd') ? 0.99 : 0;
  },
  import: importBaiduBdict,
  importDocument: (data) => importBaiduBdictDocument(data, 'baidu_bcd'),
  export: (entries, options) =>
    exportBaiduBcdDocument({ entries, docMeta: {}, sectionStats: {}, notices: [] }, options),
  exportDocument: exportBaiduBcdDocument,
};
