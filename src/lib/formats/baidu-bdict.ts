import { createEntry, type DictEntry } from '../core/types.ts';
import { BinaryReader, startsWithAscii } from './binary.ts';
import { computeSectionStats, type DictDocument, type FormatPlugin } from './types.ts';

const SM_LIST = [
  'c',
  'd',
  'b',
  'f',
  'g',
  'h',
  'ch',
  'j',
  'k',
  'l',
  'm',
  'n',
  '',
  'p',
  'q',
  'r',
  's',
  't',
  'sh',
  'zh',
  'w',
  'x',
  'y',
  'z',
];

const YM_LIST = [
  'uang',
  'iang',
  'iong',
  'ang',
  'eng',
  'ian',
  'iao',
  'ing',
  'ong',
  'uai',
  'uan',
  'ai',
  'an',
  'ao',
  'ei',
  'en',
  'er',
  'ua',
  'ie',
  'in',
  'iu',
  'ou',
  'ia',
  'ue',
  'ui',
  'un',
  'uo',
  'a',
  'e',
  'i',
  'o',
  'u',
  'v',
];

const asciiDecoder = new TextDecoder('ascii');

async function importBaiduBdict(data: Uint8Array): Promise<DictEntry[]> {
  const r = new BinaryReader(data);
  if (!startsWithAscii(data, 'biptbdsw')) {
    throw new Error('无效的百度分类词库文件头（期望 biptbdsw）');
  }

  r.seek(0x40);
  const regularOffset = r.readUint32();
  r.readUint32(); // regularSize

  r.seek(0x50);
  const engOffset = r.readUint32();
  r.readUint32(); // engSize

  r.seek(0x60);
  const mixedOffset = r.readUint32();
  r.readUint32(); // mixedSize

  r.seek(0x70);
  const regularCount = r.readUint32();
  const engCount = r.readUint32();
  const mixedCount = r.readUint32();

  const entries: DictEntry[] = [];

  // 1. 常规中文词条（部分手机版 .bcd 的 0x40 偏移字段为 0，词条紧跟在 0x350 描述区之后）
  r.seek(regularOffset > 0 ? regularOffset : 0x350);
  for (let i = 0; i < regularCount && r.remaining >= 4; i++) {
    const pyLen = r.readUint16();
    const freq = r.readUint16();
    const pinyin: string[] = [];
    for (let j = 0; j < pyLen && r.remaining >= 2; j++) {
      const smIdx = r.readUint8();
      const ymIdx = r.readUint8();
      if (smIdx === 0xff) {
        pinyin.push(String.fromCharCode(ymIdx));
      } else {
        pinyin.push((SM_LIST[smIdx] ?? '') + (YM_LIST[ymIdx] ?? ''));
      }
    }
    const word = r.readUtf16Le(pyLen * 2);
    if (word) {
      entries.push(
        createEntry(word, {
          pinyin,
          code: pinyin.join("'"),
          frequency: freq || undefined,
          codeKind: 'pinyin',
          section: 'main',
        }),
      );
    }
  }

  // 2. 英文词条
  if (engCount > 0 && engOffset < data.length) {
    r.seek(engOffset);
    for (let i = 0; i < engCount && r.remaining >= 4; i++) {
      const size = r.readUint16();
      const freq = r.readUint16();
      const word = asciiDecoder.decode(r.readBytes(size));
      if (word) {
        entries.push(
          createEntry(word, {
            code: word,
            frequency: freq || undefined,
            codeKind: 'english',
            section: 'english',
          }),
        );
      }
    }
  }

  // 3. 混合词条
  if (mixedCount > 0 && mixedOffset < data.length) {
    r.seek(mixedOffset);
    for (let i = 0; i < mixedCount && r.remaining >= 8; i++) {
      const pyLen = r.readUint16();
      const freq = r.readUint16();
      r.skip(2);
      const wordLen = r.readUint16();
      const code = r.readUtf16Le(pyLen * 2);
      const word = r.readUtf16Le(wordLen * 2);
      if (word) {
        entries.push(
          createEntry(word, {
            code,
            frequency: freq || undefined,
            codeKind: 'mixed',
            section: 'mixed',
          }),
        );
      }
    }
  }

  return entries;
}

async function importBaiduBdictDocument(
  data: Uint8Array,
  sourceFormatId: string,
): Promise<DictDocument> {
  const entries = await importBaiduBdict(data);
  const sectionStats = computeSectionStats(entries);
  const notices: string[] = [];
  if (sectionStats.english) notices.push(`含 ${sectionStats.english} 条纯英文区词条`);
  if (sectionStats.mixed) notices.push(`含 ${sectionStats.mixed} 条中英混排区词条`);
  return {
    entries,
    docMeta: { sourceFormatId },
    sectionStats,
    notices,
  };
}

export const baiduBdictFormat: FormatPlugin = {
  meta: {
    id: 'bdict',
    name: '百度分类词库',
    category: 'pinyin',
    extensions: ['.bdict'],
    isBinary: true,
    canImport: true,
    canExport: false,
    description: '百度拼音电脑端分类词库二进制格式 (.bdict，保留中文/英文/混排三分区)',
  },
  sniff(head, filename) {
    if (!startsWithAscii(head, 'biptbdsw')) return 0;
    return filename.toLowerCase().endsWith('.bdict') ? 0.99 : 0.9;
  },
  import: importBaiduBdict,
  importDocument: (data) => importBaiduBdictDocument(data, 'bdict'),
};

export const baiduBcdFormat: FormatPlugin = {
  meta: {
    id: 'bcd',
    name: '百度分类词库（手机）',
    category: 'pinyin',
    extensions: ['.bcd'],
    isBinary: true,
    canImport: true,
    canExport: false,
    description: '百度手机输入法分类词库二进制格式 (.bcd)',
  },
  sniff(head, filename) {
    if (!startsWithAscii(head, 'biptbdsw')) return 0;
    return filename.toLowerCase().endsWith('.bcd') ? 0.99 : 0;
  },
  import: importBaiduBdict,
  importDocument: (data) => importBaiduBdictDocument(data, 'bcd'),
};
