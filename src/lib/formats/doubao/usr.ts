import { createEntry, type DictEntry, toRunes } from '../../core/types.ts';
import { encodeUtf16Le } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const HEADER_SIZE = 64;
const ATTR_SIZE = 16;
const DEFAULT_EXT_SIZE = 140;
const DEFAULT_SLOT_COUNT = 2500;
const DEFAULT_DATA_CAPACITY = 80000;
const DICT_ID_USER = 12001;
const BUILD_DATE = 20230630;
const WORD_CAPACITY_PER_SLOT = 4;
const SYLLABLE_CODE_BASE = 36;

/** OimeEngine 排序后的 413 个拼音音节（含 m / n），音节码 = 36 + 下标 */
const DOUBAO_SYLLABLES = (
  'a ai an ang ao ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu ca cai can cang cao ' +
  'ce cen ceng cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui ' +
  'chun chuo ci cong cou cu cuan cui cun cuo da dai dan dang dao de dei den deng di dia dian diao die ' +
  'ding diu dong dou du duan dui dun duo e ei en eng er fa fan fang fei fen feng fiao fo fou fu ga gai ' +
  'gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo ha hai han hang hao he hei ' +
  'hen heng hong hou hu hua huai huan huang hui hun huo ji jia jian jiang jiao jie jin jing jiong jiu ju ' +
  'juan jue jun ka kai kan kang kao ke kei ken keng kong kou ku kua kuai kuan kuang kui kun kuo la lai ' +
  'lan lang lao le lei leng li lia lian liang liao lie lin ling liu lo long lou lu luan lue lun luo lv ' +
  'm ma mai man mang mao me mei men meng mi mian miao mie ming miu mo mou mu n na nai nang nao ne nei ' +
  'nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nue nun nuo nv o ou pa pai pan pang ' +
  'pao pei pen peng pi pian piao pie pin ping po pou pu qi qia qian qiang qiao qie qin qing qiong qiu qu ' +
  'quan que qun ran rang rao re ren reng ri rong rou ru rua ruan rui run ruo sa sai san sang sao se sen ' +
  'seng sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun ' +
  'shuo si song sou su suan sui sun suo ta tai tan tang tao te tei teng ti tian tiao tie ting tong tou tu ' +
  'tuan tui tun tuo wa wai wan wang wei wen weng wo wu xi xia xian xiang xiao xie xin xing xiong xiu ' +
  'xu xuan xue xun ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun za zai zan zang zao ze zei ' +
  'zen zeng zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang ' +
  'zhui zhun zhuo zi zong zou zu zuan zui zun zuo'
).split(' ');

const SYLLABLE_TO_CODE = new Map<string, number>(
  DOUBAO_SYLLABLES.map((syl, idx) => [syl, SYLLABLE_CODE_BASE + idx]),
);

function rotl8(v: number, count: number): number {
  return ((v << count) | (v >>> (8 - count))) & 0xff;
}

function rotl16(v: number, count: number): number {
  return ((v << count) | (v >>> (16 - count))) & 0xffff;
}

function encryptByte(v: number): number {
  return rotl8((v ^ 0xa5) & 0xff, 5);
}

function encryptU16(v: number): number {
  return rotl16((v ^ 0x65c9) & 0xffff, 9);
}

function decryptU16(v: number): number {
  return (rotl16(v, 7) ^ 0x65c9) & 0xffff;
}

function resolveDoubaoSyllable(raw: string): { syllable: string; code: number } | null {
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
  const code = SYLLABLE_TO_CODE.get(s);
  return code !== undefined ? { syllable: s, code } : null;
}

function getDoubaoSyllable(code: number): string | null {
  const idx = code - SYLLABLE_CODE_BASE;
  return idx >= 0 && idx < DOUBAO_SYLLABLES.length ? DOUBAO_SYLLABLES[idx]! : null;
}

interface DoubaoLayout {
  indexOffset: number;
  slotCount: number;
  dataOffset: number;
  dataCapacity: number;
  recordCount: number;
}

function parseDoubaoHeader(buf: Uint8Array): DoubaoLayout | null {
  if (buf.byteLength < HEADER_SIZE) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const headerSize = view.getUint32(0x08, true);
  const extOffset = view.getUint32(0x10, true);
  const extSize = view.getUint32(0x14, true);
  const indexOffset = view.getUint32(0x18, true);
  const slotCount = view.getUint32(0x20, true);
  const recordCount = view.getUint32(0x24, true);
  const dataOffset = view.getUint32(0x28, true);
  const dataCapacity = view.getUint32(0x2c, true);
  const keyLenField = view.getUint32(0x34, true);
  const valLenField = view.getUint32(0x38, true);
  const attrSize = view.getUint32(0x3c, true);

  const valid =
    headerSize === HEADER_SIZE &&
    attrSize === ATTR_SIZE &&
    keyLenField === 2 &&
    valLenField === 2 &&
    extOffset === headerSize &&
    indexOffset === extOffset + extSize &&
    slotCount > 0 &&
    slotCount <= 1_000_000 &&
    recordCount <= slotCount &&
    dataCapacity >= ATTR_SIZE + 4 &&
    dataOffset === indexOffset + slotCount * 4 &&
    dataOffset + dataCapacity <= buf.byteLength;

  if (!valid) return null;
  return { indexOffset, slotCount, dataOffset, dataCapacity, recordCount };
}

interface DoubaoRecord {
  codes: number[];
  key: Uint8Array;
  value: Uint8Array;
  frequency: number;
}

function compareDoubaoRecords(a: DoubaoRecord, b: DoubaoRecord): number {
  const len = Math.min(a.codes.length, b.codes.length);
  for (let i = 0; i < len; i++) {
    const diff = a.codes[i]! - b.codes[i]!;
    if (diff !== 0) return diff;
  }
  if (a.codes.length !== b.codes.length) return a.codes.length - b.codes.length;
  const vLen = Math.min(a.value.byteLength, b.value.byteLength);
  for (let i = 0; i < vLen; i++) {
    const diff = a.value[i]! - b.value[i]!;
    if (diff !== 0) return diff;
  }
  return a.value.byteLength - b.value.byteLength;
}

const asciiEncoder = new TextEncoder();

/** 豆包输入法用户词库 (usr.dat) 导入/导出插件 */
export const doubaoUsrFormat: FormatPlugin = {
  meta: {
    id: 'doubao_usr',
    name: '豆包输入法用户词库',
    ecosystem: 'doubao',
    category: 'pinyin',
    extensions: ['.dat'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L1',
    description: '豆包输入法个人词库二进制格式 (usr.dat，64B 动态容器头 + 413 音节码 + 移位异或)',
    spec: {
      paradigm: 'user_memory',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'u' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: true,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head, filename) {
    if (head.byteLength >= HEADER_SIZE) {
      const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
      const dictId = view.getUint32(0x00, true);
      const headerSize = view.getUint32(0x08, true);
      const extOffset = view.getUint32(0x10, true);
      const keyField = view.getUint32(0x34, true);
      const valField = view.getUint32(0x38, true);
      const attrSize = view.getUint32(0x3c, true);
      if (
        headerSize === HEADER_SIZE &&
        extOffset === HEADER_SIZE &&
        keyField === 2 &&
        valField === 2 &&
        attrSize === ATTR_SIZE
      ) {
        if (dictId === DICT_ID_USER) return 0.99;
        return filename.toLowerCase().endsWith('.dat') ? 0.92 : 0.82;
      }
    }
    return 0;
  },
  async import(data) {
    const layout = parseDoubaoHeader(data);
    if (!layout) {
      throw new Error('文件头不符合豆包输入法用户词库（usr.dat）格式');
    }

    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const dataEnd = layout.dataOffset + layout.dataCapacity;
    const entries: DictEntry[] = [];

    for (let i = 0; i < layout.recordCount; i++) {
      const relOffset = view.getUint32(layout.indexOffset + i * 4, true);
      if (relOffset > layout.dataCapacity - 20) continue;

      const recOffset = layout.dataOffset + relOffset;
      const keyLen = view.getUint16(recOffset + 16, true);
      if (keyLen === 0 || (keyLen & 1) !== 0) continue;

      const valLenOffset = recOffset + 18 + keyLen;
      if (valLenOffset + 2 > dataEnd) continue;

      const valLen = view.getUint16(valLenOffset, true);
      const valOffset = valLenOffset + 2;
      if (valLen < 6 || valOffset + valLen > dataEnd) continue;

      const pyLen = view.getUint16(valOffset, true);
      const wordLenOffset = valOffset + 2 + pyLen;
      if (wordLenOffset + 2 > valOffset + valLen) continue;

      const wordLen = view.getUint16(wordLenOffset, true);
      const wordOffset = wordLenOffset + 2;
      if (wordLen === 0 || wordOffset + wordLen * 2 > valOffset + valLen) continue;

      let word = '';
      for (let j = 0; j < wordLen; j++) {
        const enc = view.getUint16(wordOffset + j * 2, true);
        word += String.fromCharCode(decryptU16(enc));
      }
      if (!word.trim()) continue;

      const sylCount = keyLen / 2;
      const pinyin: string[] = [];
      for (let j = 0; j < sylCount; j++) {
        const code = view.getUint16(recOffset + 18 + j * 2, true);
        const syl = getDoubaoSyllable(code);
        if (syl) pinyin.push(syl);
      }

      const frequency = view.getUint32(recOffset, true);
      entries.push(
        createEntry(word, {
          pinyin,
          code: pinyin.join("'"),
          frequency: frequency > 0 ? frequency : 1,
          codeKind: 'pinyin',
        }),
      );
    }

    return entries;
  },
  async export(entries) {
    const records: DoubaoRecord[] = [];

    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      if (e.word.length > 0xffff) continue;
      if (toRunes(e.word).length !== e.word.length) continue;

      const rawSyls =
        e.pinyin && e.pinyin.length > 0
          ? e.pinyin
          : e.cols?.py?.[0]
            ? e.cols.py[0].split(/['\s]+/).filter(Boolean)
            : e.code
                .trim()
                .split(/['\s]+/)
                .filter(Boolean);
      if (rawSyls.length !== e.word.length) continue;

      const codes: number[] = [];
      let pinyinJoined = '';
      let ok = true;
      for (const s of rawSyls) {
        const resolved = resolveDoubaoSyllable(s);
        if (!resolved) {
          ok = false;
          break;
        }
        codes.push(resolved.code);
        pinyinJoined += resolved.syllable;
      }
      if (!ok || pinyinJoined.length > 0xffff) continue;

      const key = new Uint8Array(codes.length * 2);
      if (key.byteLength > 0xffff) continue;
      const keyView = new DataView(key.buffer);
      for (let i = 0; i < codes.length; i++) {
        keyView.setUint16(i * 2, codes[i]!, true);
      }

      const pyBytes = asciiEncoder.encode(pinyinJoined);
      const wordBytes = encodeUtf16Le(e.word);
      const value = new Uint8Array(2 + pyBytes.byteLength + 2 + wordBytes.byteLength);
      if (value.byteLength > 0xffff) continue;
      const valView = new DataView(value.buffer);
      valView.setUint16(0, pyBytes.byteLength, true);
      for (let i = 0; i < pyBytes.byteLength; i++) {
        value[2 + i] = encryptByte(pyBytes[i]!);
      }

      const wordLenOff = 2 + pyBytes.byteLength;
      valView.setUint16(wordLenOff, e.word.length, true);
      const wordView = new DataView(wordBytes.buffer, wordBytes.byteOffset, wordBytes.byteLength);
      for (let i = 0; i < e.word.length; i++) {
        valView.setUint16(
          wordLenOff + 2 + i * 2,
          encryptU16(wordView.getUint16(i * 2, true)),
          true,
        );
      }

      records.push({
        codes,
        key,
        value,
        frequency:
          e.frequency && e.frequency > 0 ? Math.min(0xffffffff, Math.round(e.frequency)) : 1,
      });
    }

    records.sort(compareDoubaoRecords);

    let totalDataBytes = 0;
    for (const r of records) {
      totalDataBytes += 20 + r.key.byteLength + r.value.byteLength;
    }

    const slotCount = Math.max(DEFAULT_SLOT_COUNT, records.length);
    const dataCapacity = Math.max(DEFAULT_DATA_CAPACITY, totalDataBytes + 64);
    const extSize = DEFAULT_EXT_SIZE;
    const indexOffset = HEADER_SIZE + extSize;
    const dataOffset = indexOffset + slotCount * 4;
    const fileSize = dataOffset + dataCapacity;

    const image = new Uint8Array(fileSize);
    const view = new DataView(image.buffer);
    const now = Math.floor(Date.now() / 1000) >>> 0;

    let dataUsed = 0;
    let freqSum = 0;
    let singleSylCount = 0;
    for (let i = 0; i < records.length; i++) {
      const r = records[i]!;
      view.setUint32(indexOffset + i * 4, dataUsed, true);
      const off = dataOffset + dataUsed;

      view.setUint32(off, r.frequency, true);
      view.setUint32(off + 4, i + 1, true);
      view.setUint32(off + 8, now, true);
      view.setUint16(off + 12, 0, true);
      view.setUint16(off + 14, 0, true);
      view.setUint16(off + 16, r.key.byteLength, true);
      image.set(r.key, off + 18);

      const valLenOff = off + 18 + r.key.byteLength;
      view.setUint16(valLenOff, r.value.byteLength, true);
      image.set(r.value, valLenOff + 2);

      dataUsed += 20 + r.key.byteLength + r.value.byteLength;
      freqSum += r.frequency;
      if (r.codes.length === 1) singleSylCount++;
    }

    // 64B 头部
    view.setUint32(0x00, DICT_ID_USER, true);
    view.setUint32(0x04, BUILD_DATE, true);
    view.setUint32(0x08, HEADER_SIZE, true);
    view.setUint32(0x0c, fileSize, true);
    view.setUint32(0x10, HEADER_SIZE, true);
    view.setUint32(0x14, extSize, true);
    view.setUint32(0x18, indexOffset, true);
    view.setUint32(0x1c, slotCount * WORD_CAPACITY_PER_SLOT, true);
    view.setUint32(0x20, slotCount, true);
    view.setUint32(0x24, records.length, true);
    view.setUint32(0x28, dataOffset, true);
    view.setUint32(0x2c, dataCapacity, true);
    view.setUint32(0x30, dataUsed, true);
    view.setUint32(0x34, 2, true);
    view.setUint32(0x38, 2, true);
    view.setUint32(0x3c, ATTR_SIZE, true);

    // 扩展统计区
    const extBase = HEADER_SIZE;
    view.setUint32(extBase + 0x00, records.length, true);
    view.setUint32(extBase + 0x04, now, true);
    view.setUint32(extBase + 0x08, Math.min(freqSum, 0xffffffff) >>> 0, true);
    view.setUint32(extBase + 0x0c, singleSylCount, true);
    const triSum = Math.floor((records.length * (records.length + 1)) / 2);
    view.setUint32(extBase + 0x10, Math.min(triSum, 0xffffffff) >>> 0, true);

    return image;
  },
};
