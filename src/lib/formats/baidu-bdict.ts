import { createEntry, type DictEntry, toRunes } from '../core/types.ts';
import { BinaryReader, BinaryWriter, encodeUtf16Le, startsWithAscii } from './binary.ts';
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

const BCD_HEADER_SIZE = 0x350;
const BCD_DEFAULT_FREQ = 300;
const BCD_SYLLABLE_INDEX: Map<string, [number, number]> = (() => {
  const m = new Map<string, [number, number]>();
  for (let sm = 0; sm < SM_LIST.length; sm++) {
    for (let ym = 0; ym < YM_LIST.length; ym++) {
      m.set(`${SM_LIST[sm]}${YM_LIST[ym]}`, [sm, ym]);
    }
  }
  return m;
})();

function normalizeBcdSyllable(raw: string): string {
  let s = raw
    .trim()
    .toLowerCase()
    .replaceAll(/[1-5'\s]/g, '')
    .replaceAll(/[āáǎà]/g, 'a')
    .replaceAll(/[ēéěè]/g, 'e')
    .replaceAll(/[īíǐì]/g, 'i')
    .replaceAll(/[ōóǒò]/g, 'o')
    .replaceAll(/[ūúǔù]/g, 'u')
    .replaceAll(/[üǖǘǚǜ]/g, 'v')
    .replaceAll('u:', 'v');
  if (s === 'lve') s = 'lue';
  else if (s === 'nve') s = 'nue';
  return s;
}

function writeUtf16FixedField(buf: Uint8Array, offset: number, maxBytes: number, text: string) {
  const bytes = encodeUtf16Le(text);
  buf.set(bytes.subarray(0, Math.min(bytes.byteLength, maxBytes)), offset);
}

function resolveBcdDictId(name: string): number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < name.length; i++) {
    hash = Math.imul(hash ^ name.charCodeAt(i), 16777619) >>> 0;
  }
  return (hash % 9_000_000) + 1_000_000;
}

async function exportBaiduBcdDocument(
  doc: DictDocument,
  options?: Record<string, unknown>,
): Promise<Uint8Array> {
  const payload = new BinaryWriter();
  const sampleWords: string[] = [];
  let count = 0;

  for (const e of doc.entries) {
    if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
    if (e.word.length > 0xffff) continue;
    if (toRunes(e.word).length !== e.word.length) continue;

    const syls =
      e.pinyin && e.pinyin.length > 0
        ? e.pinyin
        : e.cols?.py?.[0]
          ? e.cols.py[0].split(/['\s]+/).filter(Boolean)
          : e.code
              .trim()
              .split(/['\s]+/)
              .filter(Boolean);
    if (syls.length !== e.word.length) continue;

    const pyBytes = new Uint8Array(e.word.length * 2);
    let ok = true;
    for (let i = 0; i < e.word.length; i++) {
      const codeUnit = e.word.charCodeAt(i);
      if (codeUnit <= 0x7f) {
        pyBytes[i * 2] = 0xff;
        pyBytes[i * 2 + 1] = codeUnit;
        continue;
      }
      const pair = BCD_SYLLABLE_INDEX.get(normalizeBcdSyllable(syls[i]!));
      if (!pair) {
        ok = false;
        break;
      }
      pyBytes[i * 2] = pair[0];
      pyBytes[i * 2 + 1] = pair[1];
    }
    if (!ok) continue;

    payload.writeUint16(e.word.length);
    const freq =
      e.frequency !== undefined && e.frequency > 0
        ? Math.min(0xffff, Math.round(e.frequency))
        : BCD_DEFAULT_FREQ;
    payload.writeUint16(freq);
    payload.writeBytes(pyBytes);
    payload.writeBytes(encodeUtf16Le(e.word));
    count++;
    if (sampleWords.length < 5) sampleWords.push(e.word);
  }

  const header = new Uint8Array(BCD_HEADER_SIZE);
  const view = new DataView(header.buffer);
  const magic = new TextEncoder().encode('biptbdsw');
  header.set(magic, 0);
  view.setUint32(0x08, 1, true);

  const rawName =
    (typeof options?.dictName === 'string' && options.dictName.trim()) ||
    doc.docMeta.title ||
    'dictx 词库';
  const name = rawName.slice(0, 32);
  const author = 'dictx'.slice(0, 32);
  const example = sampleWords.join('、').slice(0, 32);
  const description = (doc.docMeta.description || '由 dictx 浏览器本地生成').slice(0, 256);

  view.setUint32(0x10, resolveBcdDictId(name), true);
  view.setUint32(0x18, 1, true);
  view.setUint32(0x2c, 1, true);
  view.setUint32(0x70, count, true);
  view.setUint32(0x250, count, true);

  view.setUint32(0x80, name.length, true);
  view.setUint32(0x84, author.length, true);
  view.setUint32(0x88, example.length, true);
  view.setUint32(0x8c, description.length, true);

  writeUtf16FixedField(header, 0x90, 0x40, name);
  writeUtf16FixedField(header, 0xd0, 0x40, author);
  writeUtf16FixedField(header, 0x110, 0x40, example);
  writeUtf16FixedField(header, 0x150, 0x200, description);

  const body = payload.toUint8Array();
  const out = new Uint8Array(header.byteLength + body.byteLength);
  out.set(header, 0);
  out.set(body, header.byteLength);
  return out;
}

export const baiduBcdFormat: FormatPlugin = {
  meta: {
    id: 'bcd',
    name: '百度分类词库（手机）',
    category: 'pinyin',
    extensions: ['.bcd'],
    isBinary: true,
    canImport: true,
    canExport: true,
    description: '百度手机输入法分类词库二进制格式 (.bcd，支持双向读写，避免手机端导入大 txt 截断)',
  },
  sniff(head, filename) {
    if (!startsWithAscii(head, 'biptbdsw')) return 0;
    return filename.toLowerCase().endsWith('.bcd') ? 0.99 : 0;
  },
  import: importBaiduBdict,
  importDocument: (data) => importBaiduBdictDocument(data, 'bcd'),
  export: (entries, options) =>
    exportBaiduBcdDocument({ entries, docMeta: {}, sectionStats: {}, notices: [] }, options),
  exportDocument: exportBaiduBcdDocument,
};
