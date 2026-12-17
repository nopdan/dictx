import { createEntry, type DictEntry, toRunes } from '../../core/types.ts';
import { decodeTextAuto, encodeTextLines } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const IFLY_HEADER = (count: number) => `###注释部分，请勿修改###
#此文本文件为讯飞输入法用户词库导出所生成
#版本信息:30000008
#词库容量:16384
#词条个数:${count}
#讯飞输入法下载地址:
#http://ime.voicecloud.cn

###格式说明###
#文本编码方式:UTF-8
#词条 类型
#词条部分：限纯中文或纯英文词条，不含空格。中文词条长度上限为16，英文词条长度上限为32
#类型取值：1－联系人，0－其它，若无此项或取值非法，则默认做0处理

###以下为正文内容###`;

/** 讯飞输入法用户词库文本（UTF-8 带官方注释头，2~16 字纯词条） */
export const iflyTxtFormat: FormatPlugin = {
  meta: {
    id: 'ifly_txt',
    name: '讯飞输入法',
    ecosystem: 'other',
    category: 'words',
    extensions: ['.txt'],
    isBinary: false,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: '讯飞输入法用户词库文本格式（UTF-8 带官方注释头，2~16 字纯词条）',
    spec: {
      paradigm: 'generic',
      codeSpec: { kind: 'none', required: false, separator: 'auto', umlaut: 'any' },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: { minLen: 2, maxLen: 16, forbidWhitespace: true },
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    const sample = decodeTextAuto(head.subarray(0, 4096));
    if (sample.includes('讯飞输入法用户词库') || sample.includes('ime.voicecloud.cn')) {
      return 0.99;
    }
    if (filename.toLowerCase().includes('ifly') || filename.includes('讯飞')) {
      return 0.85;
    }
    return 0;
  },
  async import(data) {
    const text = decodeTextAuto(data);
    const entries: DictEntry[] = [];
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const word = line.split(/\s+/)[0]?.trim();
      if (word) {
        entries.push(createEntry(word, { code: '', codeKind: 'unknown' }));
      }
    }
    return entries;
  },
  async export(entries, options) {
    const words: string[] = [];
    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const w = e.word.trim();
      const len = toRunes(w).length;
      if (len >= 2 && len <= 16 && !/\s/.test(w)) {
        words.push(w);
      }
    }
    const headerLines = IFLY_HEADER(words.length).split('\n');
    return encodeTextLines([...headerLines, ...words], {
      encoding: 'utf-8',
      lineEnding: '\n',
      ...options,
    });
  },
};
