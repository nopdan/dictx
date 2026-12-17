import { startsWithAscii } from '../core/binary.ts';
import {
  BDICT_MAGIC_ASCII,
  importBaiduBdict,
  importBaiduBdictDocument,
} from '../core/codecs/bdict-codec.ts';
import type { FormatPlugin } from '../core/types.ts';

export const baiduBdictFormat: FormatPlugin = {
  meta: {
    id: 'baidu_bdict',
    name: '百度分类词库',
    ecosystem: 'baidu',
    category: 'pinyin',
    extensions: ['.bdict'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L3',
    description: '百度拼音电脑端分类词库二进制格式 (.bdict，保留中文/英文/混排三分区)',
    spec: {
      paradigm: 'slm_pinyin',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: { importable: ['main', 'english', 'mixed'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason: '百度分类词库含内部偏移索引与未知校验区，目前仅支持解析',
      },
    },
  },
  sniff(head, filename) {
    if (!startsWithAscii(head, BDICT_MAGIC_ASCII)) return 0;
    return filename.toLowerCase().endsWith('.bdict') ? 0.99 : 0.9;
  },
  import: importBaiduBdict,
  importDocument: (data) => importBaiduBdictDocument(data, 'baidu_bdict'),
};
