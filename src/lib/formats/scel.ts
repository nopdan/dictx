import { createEntry, type DictEntry } from '../core/types.ts';
import {
  BinaryReader,
  BinaryWriter,
  decodeUtf16Le,
  encodeUtf16Le,
  startsWithBytes,
} from './binary.ts';
import {
  computeSectionStats,
  type DictDocMeta,
  type DictDocument,
  type FormatPlugin,
} from './types.ts';

const DEFAULT_PINYIN_LIST = [
  'a',
  'ai',
  'an',
  'ang',
  'ao',
  'ba',
  'bai',
  'ban',
  'bang',
  'bao',
  'bei',
  'ben',
  'beng',
  'bi',
  'bian',
  'biao',
  'bie',
  'bin',
  'bing',
  'bo',
  'bu',
  'ca',
  'cai',
  'can',
  'cang',
  'cao',
  'ce',
  'cen',
  'ceng',
  'cha',
  'chai',
  'chan',
  'chang',
  'chao',
  'che',
  'chen',
  'cheng',
  'chi',
  'chong',
  'chou',
  'chu',
  'chua',
  'chuai',
  'chuan',
  'chuang',
  'chui',
  'chun',
  'chuo',
  'ci',
  'cong',
  'cou',
  'cu',
  'cuan',
  'cui',
  'cun',
  'cuo',
  'da',
  'dai',
  'dan',
  'dang',
  'dao',
  'de',
  'dei',
  'den',
  'deng',
  'di',
  'dia',
  'dian',
  'diao',
  'die',
  'ding',
  'diu',
  'dong',
  'dou',
  'du',
  'duan',
  'dui',
  'dun',
  'duo',
  'e',
  'ei',
  'en',
  'eng',
  'er',
  'fa',
  'fan',
  'fang',
  'fei',
  'fen',
  'feng',
  'fiao',
  'fo',
  'fou',
  'fu',
  'ga',
  'gai',
  'gan',
  'gang',
  'gao',
  'ge',
  'gei',
  'gen',
  'geng',
  'gong',
  'gou',
  'gu',
  'gua',
  'guai',
  'guan',
  'guang',
  'gui',
  'gun',
  'guo',
  'ha',
  'hai',
  'han',
  'hang',
  'hao',
  'he',
  'hei',
  'hen',
  'heng',
  'hong',
  'hou',
  'hu',
  'hua',
  'huai',
  'huan',
  'huang',
  'hui',
  'hun',
  'huo',
  'ji',
  'jia',
  'jian',
  'jiang',
  'jiao',
  'jie',
  'jin',
  'jing',
  'jiong',
  'jiu',
  'ju',
  'juan',
  'jue',
  'jun',
  'ka',
  'kai',
  'kan',
  'kang',
  'kao',
  'ke',
  'kei',
  'ken',
  'keng',
  'kong',
  'kou',
  'ku',
  'kua',
  'kuai',
  'kuan',
  'kuang',
  'kui',
  'kun',
  'kuo',
  'la',
  'lai',
  'lan',
  'lang',
  'lao',
  'le',
  'lei',
  'leng',
  'li',
  'lia',
  'lian',
  'liang',
  'liao',
  'lie',
  'lin',
  'ling',
  'liu',
  'lo',
  'long',
  'lou',
  'lu',
  'luan',
  'lue',
  'lun',
  'luo',
  'lv',
  'ma',
  'mai',
  'man',
  'mang',
  'mao',
  'me',
  'mei',
  'men',
  'meng',
  'mi',
  'mian',
  'miao',
  'mie',
  'min',
  'ming',
  'miu',
  'mo',
  'mou',
  'mu',
  'na',
  'nai',
  'nan',
  'nang',
  'nao',
  'ne',
  'nei',
  'nen',
  'neng',
  'ni',
  'nian',
  'niang',
  'niao',
  'nie',
  'nin',
  'ning',
  'niu',
  'nong',
  'nou',
  'nu',
  'nuan',
  'nue',
  'nun',
  'nuo',
  'nv',
  'o',
  'ou',
  'pa',
  'pai',
  'pan',
  'pang',
  'pao',
  'pei',
  'pen',
  'peng',
  'pi',
  'pian',
  'piao',
  'pie',
  'pin',
  'ping',
  'po',
  'pou',
  'pu',
  'qi',
  'qia',
  'qian',
  'qiang',
  'qiao',
  'qie',
  'qin',
  'qing',
  'qiong',
  'qiu',
  'qu',
  'quan',
  'que',
  'qun',
  'ran',
  'rang',
  'rao',
  're',
  'ren',
  'reng',
  'ri',
  'rong',
  'rou',
  'ru',
  'rua',
  'ruan',
  'rui',
  'run',
  'ruo',
  'sa',
  'sai',
  'san',
  'sang',
  'sao',
  'se',
  'sen',
  'seng',
  'sha',
  'shai',
  'shan',
  'shang',
  'shao',
  'she',
  'shei',
  'shen',
  'sheng',
  'shi',
  'shou',
  'shu',
  'shua',
  'shuai',
  'shuan',
  'shuang',
  'shui',
  'shun',
  'shuo',
  'si',
  'song',
  'sou',
  'su',
  'suan',
  'sui',
  'sun',
  'suo',
  'ta',
  'tai',
  'tan',
  'tang',
  'tao',
  'te',
  'tei',
  'teng',
  'ti',
  'tian',
  'tiao',
  'tie',
  'ting',
  'tong',
  'tou',
  'tu',
  'tuan',
  'tui',
  'tun',
  'tuo',
  'wa',
  'wai',
  'wan',
  'wang',
  'wei',
  'wen',
  'weng',
  'wo',
  'wu',
  'xi',
  'xia',
  'xian',
  'xiang',
  'xiao',
  'xie',
  'xin',
  'xing',
  'xiong',
  'xiu',
  'xu',
  'xuan',
  'xue',
  'xun',
  'ya',
  'yan',
  'yang',
  'yao',
  'ye',
  'yi',
  'yin',
  'ying',
  'yo',
  'yong',
  'you',
  'yu',
  'yuan',
  'yue',
  'yun',
  'za',
  'zai',
  'zan',
  'zang',
  'zao',
  'ze',
  'zei',
  'zen',
  'zeng',
  'zha',
  'zhai',
  'zhan',
  'zhang',
  'zhao',
  'zhe',
  'zhei',
  'zhen',
  'zheng',
  'zhi',
  'zhong',
  'zhou',
  'zhu',
  'zhua',
  'zhuai',
  'zhuan',
  'zhuang',
  'zhui',
  'zhun',
  'zhuo',
  'zi',
  'zong',
  'zou',
  'zu',
  'zuan',
  'zui',
  'zun',
  'zuo',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
];

const DEFAULT_PINYIN_MAP = new Map<string, number>(DEFAULT_PINYIN_LIST.map((py, idx) => [py, idx]));

const PHRASE_OFFSET = 0x5c;
const DELTBL_OFFSET = 0x74;
const TIMESTAMP_OFFSET = 0x11c;
const ENTRY_OFFSET = 0x120;
const NAME_OFFSET = 0x130;
const CATEGORY_OFFSET = 0x338;
const DESC_OFFSET = 0x540;
const EXAMPLE_OFFSET = 0xd40;
const SCEL_HEADER_SIZE = 0x1540;
const SCEL_MAGIC = [0x40, 0x15, 0x00, 0x00];

/** 将音节规范化为搜狗 413 拼音表键（支持 lve→lue、nve→nue 兼容） */
export function normalizeSogouSyllable(syllable: string): string {
  const lower = syllable.trim().toLowerCase();
  if (lower === 'lve') return 'lue';
  if (lower === 'nve') return 'nue';
  return lower;
}

/** 严格查询搜狗 413 拼音表索引；未命中返回 undefined（不再静默回落成 0 / 'a'） */
export function resolveSogouPinyinIndex(syllable: string): number | undefined {
  const norm = normalizeSogouSyllable(syllable);
  if (!norm) return undefined;
  const direct = DEFAULT_PINYIN_MAP.get(norm);
  if (direct !== undefined) return direct;
  if (norm === '#') return 482;
  const upper = DEFAULT_PINYIN_MAP.get(syllable.trim().toUpperCase());
  return upper;
}

function lookupPinyin(idx: number, pys: string[]): string {
  if (idx < pys.length) {
    return pys[idx] ?? '';
  }
  if (idx === 482) return '#';
  return String(idx - pys.length);
}

async function importScelDocument(
  data: Uint8Array,
  sourceFormatId = 'scel',
): Promise<DictDocument> {
  const r = new BinaryReader(data);
  const pyTableOffset = r.readUint32();
  const magic = r.readUint32();
  if (pyTableOffset < 0x1000 || pyTableOffset >= data.length || magic === 0) {
    throw new Error('无效的细胞词库文件头');
  }

  r.seek(PHRASE_OFFSET);
  const phraseCount = r.readUint32();
  const phraseOffset = r.readUint32();
  const phraseSize = r.readUint32();
  r.skip(4);
  const phraseEndOffset = r.readUint32();
  const hasValidPhrases = phraseCount > 0 && phraseEndOffset === phraseOffset + phraseSize;

  r.seek(DELTBL_OFFSET);
  const deltblCount = r.readUint32();
  const deltblOffset = r.readUint32();
  const deltblSize = r.readUint32();
  const hasValidBlacklist =
    deltblCount > 0 && deltblOffset > 0 && deltblOffset + deltblSize <= data.length;

  r.seek(TIMESTAMP_OFFSET);
  const createdAt = r.readUint32();

  r.seek(ENTRY_OFFSET);
  const codeCount = r.readUint32();

  const readHeaderText = (offset: number, maxBytes: number): string => {
    if (offset + 2 > data.length) return '';
    return decodeUtf16Le(data.subarray(offset, Math.min(data.length, offset + maxBytes))).trim();
  };
  const title = readHeaderText(NAME_OFFSET, 520);
  const category = readHeaderText(CATEGORY_OFFSET, 520);
  const description = readHeaderText(DESC_OFFSET, 2048);
  const examplesRaw = readHeaderText(EXAMPLE_OFFSET, 2048);
  const examples = examplesRaw ? examplesRaw.split(/\s+/).filter(Boolean).slice(0, 12) : [];

  // 读取拼音表
  r.seek(pyTableOffset);
  const pyListLen = r.readUint32();
  let pys: string[];
  if (pyListLen === 0) {
    pys = DEFAULT_PINYIN_LIST;
  } else {
    pys = new Array<string>(pyListLen).fill('');
    for (let i = 0; i < pyListLen && r.remaining >= 4; i++) {
      const idx = r.readUint16();
      const len = r.readUint16();
      const str = r.readUtf16Le(len);
      if (idx < pys.length) {
        pys[idx] = str;
      }
    }
  }

  const entries: DictEntry[] = [];

  // 1. 标准拼音词条区（section: 'main'）
  for (let i = 0; i < codeCount && r.remaining >= 4; i++) {
    const repeat = r.readUint16();
    const pyByteLen = r.readUint16();
    const pyLen = Math.floor(pyByteLen / 2);
    const pinyin: string[] = [];
    for (let j = 0; j < pyLen && r.remaining >= 2; j++) {
      const idx = r.readUint16();
      pinyin.push(lookupPinyin(idx, pys));
    }

    for (let k = 0; k < repeat && r.remaining >= 4; k++) {
      const wordSize = r.readUint16();
      const word = r.readUtf16Le(wordSize);
      const extSize = r.readUint16();
      let freq = 0;
      if (extSize >= 4 && r.remaining >= 4) {
        freq = r.readUint32();
        if (extSize > 4) {
          r.skip(extSize - 4);
        }
      } else if (extSize > 0) {
        r.skip(extSize);
      }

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
  }

  // 2. 原生短语区（section: 'phrase'）
  let importedPhraseCount = 0;
  if (hasValidPhrases && phraseOffset < data.length) {
    r.seek(phraseOffset);
    for (let i = 0; i < phraseCount && r.remaining >= 19; i++) {
      const info = r.readBytes(17);
      const codeSize = r.readUint16();
      if (info[2] === 0x01) {
        const pyLen = Math.floor(codeSize / 2);
        const pinyin: string[] = [];
        for (let j = 0; j < pyLen && r.remaining >= 2; j++) {
          pinyin.push(lookupPinyin(r.readUint16(), pys));
        }
        const wordSize = r.readUint16();
        const word = r.readUtf16Le(wordSize);
        if (word) {
          importedPhraseCount++;
          entries.push(
            createEntry(word, {
              pinyin,
              code: pinyin.join("'"),
              codeKind: 'pinyin',
              section: 'phrase',
            }),
          );
        }
      } else {
        const code = r.readUtf16Le(codeSize);
        const wordSize = r.readUint16();
        const word = r.readUtf16Le(wordSize);
        if (word) {
          importedPhraseCount++;
          entries.push(
            createEntry(word, {
              code,
              codeKind: 'shortcut',
              section: 'phrase',
            }),
          );
        }
      }
    }
  }

  // 3. 黑名单删除词区（section: 'blacklist'）
  let importedBlacklistCount = 0;
  if (hasValidBlacklist && deltblOffset < data.length) {
    r.seek(deltblOffset);
    for (let i = 0; i < deltblCount && r.remaining >= 2; i++) {
      const charCount = r.readUint16();
      const wordBytes = charCount * 2;
      if (wordBytes > r.remaining) break;
      const word = r.readUtf16Le(wordBytes);
      if (word) {
        importedBlacklistCount++;
        entries.push(
          createEntry(word, {
            code: '',
            codeKind: 'none',
            section: 'blacklist',
          }),
        );
      }
    }
  }

  const docMeta: DictDocMeta = {
    sourceFormatId,
    title: title || undefined,
    category: category || undefined,
    description: description || undefined,
    examples: examples.length > 0 ? examples : undefined,
    createdAt: createdAt || undefined,
  };

  const notices: string[] = [];
  if (title) notices.push(`词库名：${title}`);
  if (importedPhraseCount > 0) notices.push(`含 ${importedPhraseCount} 条短语区词条`);
  if (importedBlacklistCount > 0) notices.push(`含 ${importedBlacklistCount} 条黑名单词条`);

  return {
    entries,
    docMeta,
    sectionStats: computeSectionStats(entries),
    notices,
  };
}

async function importScel(data: Uint8Array): Promise<DictEntry[]> {
  const doc = await importScelDocument(data);
  return doc.entries.filter((e) => e.section !== 'blacklist');
}

function rotl32(x: number, n: number): number {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

/**
 * 搜狗细胞词库定制 MD5 校验和（用于写入 0x0C..0x1B 供真实搜狗输入法校验通过）
 */
export function computeSogouMd5(data: Uint8Array): Uint32Array {
  const state = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]);
  const x = new Uint32Array(16);

  const processBlock = (block: Uint8Array, offset: number) => {
    const view = new DataView(block.buffer, block.byteOffset + offset, 64);
    for (let i = 0; i < 16; i++) {
      x[i] = view.getUint32(i * 4, true);
    }

    let a = state[0]!;
    let b = state[1]!;
    let c = state[2]!;
    let d = state[3]!;

    // round 1
    a = (rotl32((((~b & d) | (c & b)) + x[0]! + 0xd76aa478 + a) >>> 0, 7) + b) >>> 0;
    d = (rotl32((((~a & c) | (b & a)) + x[1]! + 0xe8c7b756 + d) >>> 0, 12) + a) >>> 0;
    c = (rotl32((((~d & b) | (d & a)) + x[2]! + 0x242070db + c) >>> 0, 17) + d) >>> 0;
    b = (rotl32((((~c & a) | (d & c)) + x[3]! + 0xc1bdceee + b) >>> 0, 22) + c) >>> 0;
    a = (rotl32((((~b & d) | (c & b)) + x[4]! + 0xf57c0faf + a) >>> 0, 7) + b) >>> 0;
    d = (rotl32((((~a & c) | (b & a)) + x[5]! + 0x4787c62a + d) >>> 0, 12) + a) >>> 0;
    c = (rotl32((((~d & b) | (d & a)) + x[6]! + 0xa8304613 + c) >>> 0, 17) + d) >>> 0;
    b = (rotl32((((~c & a) | (d & c)) + x[7]! + 0xfd469501 + b) >>> 0, 22) + c) >>> 0;
    a = (rotl32((((~b & d) | (c & b)) + x[8]! + 0x698098d8 + a) >>> 0, 7) + b) >>> 0;
    d = (rotl32((((~a & c) | (b & a)) + x[9]! + 0x8b44f7af + d) >>> 0, 12) + a) >>> 0;
    c = (rotl32((((~d & b) | (d & a)) + x[10]! + 0xffff5bb1 + c) >>> 0, 17) + d) >>> 0;
    b = (rotl32((((~c & a) | (d & c)) + x[11]! + 0x895cd7be + b) >>> 0, 22) + c) >>> 0;
    a = (rotl32((((~b & d) | (c & b)) + x[12]! + 0x6b901122 + a) >>> 0, 7) + b) >>> 0;
    d = (rotl32((((~a & c) | (b & a)) + x[13]! + 0xfd987193 + d) >>> 0, 12) + a) >>> 0;
    c = (rotl32((((~d & b) | (d & a)) + x[14]! + 0xa679438e + c) >>> 0, 17) + d) >>> 0;
    b = (rotl32((((~c & a) | (d & c)) + x[15]! + 0x49b40821 + b) >>> 0, 22) + c) >>> 0;

    // round 2
    a = (rotl32((((~d & c) | (d & b)) + x[1]! + 0xf61e2562 + a) >>> 0, 5) + b) >>> 0;
    d = (rotl32((((~c & b) | (c & a)) + x[6]! + 0xc040b340 + d) >>> 0, 9) + a) >>> 0;
    c = (rotl32((((~b & a) | (d & b)) + x[11]! + 0x265e5a51 + c) >>> 0, 14) + d) >>> 0;
    b = (rotl32((((~a & d) | (c & a)) + x[0]! + 0xe9b6c7aa + b) >>> 0, 20) + c) >>> 0;
    a = (rotl32((((~d & c) | (d & b)) + x[5]! + 0xd62f105d + a) >>> 0, 5) + b) >>> 0;
    d = (rotl32((((~c & b) | (c & a)) + x[10]! + 0x02441453 + d) >>> 0, 9) + a) >>> 0;
    c = (rotl32((((~b & a) | (d & b)) + x[15]! + 0xd8a1e681 + c) >>> 0, 14) + d) >>> 0;
    b = (rotl32((((~a & d) | (c & a)) + x[4]! + 0xe7d3fbc8 + b) >>> 0, 20) + c) >>> 0;
    a = (rotl32((((~d & c) | (d & b)) + x[9]! + 0x21e1cde6 + a) >>> 0, 5) + b) >>> 0;
    d = (rotl32((((~c & b) | (c & a)) + x[14]! + 0xc33707d6 + d) >>> 0, 9) + a) >>> 0;
    c = (rotl32((((~b & a) | (d & b)) + x[3]! + 0xf4d50d87 + c) >>> 0, 14) + d) >>> 0;
    b = (rotl32((((~a & d) | (c & a)) + x[8]! + 0x455a14ed + b) >>> 0, 20) + c) >>> 0;
    a = (rotl32((((~d & c) | (d & b)) + x[13]! + 0xa9e3e905 + a) >>> 0, 5) + b) >>> 0;
    d = (rotl32((((~c & b) | (c & a)) + x[2]! + 0xfcefa3f8 + d) >>> 0, 9) + a) >>> 0;
    c = (rotl32((((~b & a) | (d & b)) + x[7]! + 0x676f02d9 + c) >>> 0, 14) + d) >>> 0;
    b = (rotl32((((~a & d) | (c & a)) + x[12]! + 0x8d2a4c8a + b) >>> 0, 20) + c) >>> 0;

    // round 3（注意搜狗定制 MD5 在此处交换了 a/b 寄存器流）
    a = (rotl32(((d ^ c ^ b) + x[5]! + 0xfffa3942 + a) >>> 0, 4) + b) >>> 0;
    d = (rotl32(((c ^ b ^ a) + x[8]! + 0x8771f681 + d) >>> 0, 11) + a) >>> 0;
    c = (rotl32(((d ^ b ^ a) + x[11]! + 0x6d9d6122 + c) >>> 0, 16) + d) >>> 0;
    b = ((d ^ c ^ a) + x[14]! + 0xfde5380c + b) >>> 0;
    const magic = (rotl32(b, 23) + c) >>> 0;
    a = (a + 0xa4beea44 + (d ^ c ^ magic) + x[1]!) >>> 0;
    b = (rotl32(a, 4) + magic) >>> 0;
    d = (rotl32(((c ^ magic ^ b) + x[4]! + 0x4bdecfa9 + d) >>> 0, 11) + b) >>> 0;
    c = (rotl32(((d ^ magic ^ b) + x[7]! + 0xf6bb4b60 + c) >>> 0, 16) + d) >>> 0;
    a = (rotl32((magic + 0xbebfbc70 + (d ^ c ^ b) + x[10]!) >>> 0, 23) + c) >>> 0;
    b = (rotl32(((d ^ c ^ a) + x[13]! + 0x289b7ec6 + b) >>> 0, 4) + a) >>> 0;
    d = (rotl32(((c ^ a ^ b) + x[0]! + 0xeaa127fa + d) >>> 0, 11) + b) >>> 0;
    c = (rotl32(((d ^ a ^ b) + x[3]! + 0xd4ef3085 + c) >>> 0, 16) + d) >>> 0;
    a = (rotl32((a + 0x04881d05 + (d ^ c ^ b) + x[6]!) >>> 0, 23) + c) >>> 0;
    b = (rotl32(((d ^ c ^ a) + x[9]! + 0xd9d4d039 + b) >>> 0, 4) + a) >>> 0;
    d = (rotl32(((c ^ a ^ b) + x[12]! + 0xe6db99e5 + d) >>> 0, 11) + b) >>> 0;
    c = (rotl32(((d ^ a ^ b) + x[15]! + 0x1fa27cf8 + c) >>> 0, 16) + d) >>> 0;
    a = (rotl32(((d ^ c ^ b) + x[2]! + 0xc4ac5665 + a) >>> 0, 23) + c) >>> 0;

    // round 4
    b = (rotl32((((~d | a) ^ c) + x[0]! + 0xf4292244 + b) >>> 0, 6) + a) >>> 0;
    d = (rotl32((((~c | b) ^ a) + x[7]! + 0x432aff97 + d) >>> 0, 10) + b) >>> 0;
    c = (rotl32((((~a | d) ^ b) + x[14]! + 0xab9423a7 + c) >>> 0, 15) + d) >>> 0;
    a = (rotl32((((~b | c) ^ d) + x[5]! + 0xfc93a039 + a) >>> 0, 21) + c) >>> 0;
    b = (rotl32((((~d | a) ^ c) + x[12]! + 0x655b59c3 + b) >>> 0, 6) + a) >>> 0;
    d = (rotl32((((~c | b) ^ a) + x[3]! + 0x8f0ccc92 + d) >>> 0, 10) + b) >>> 0;
    c = (rotl32((((~a | d) ^ b) + x[10]! + 0xffeff47d + c) >>> 0, 15) + d) >>> 0;
    a = (rotl32((((~b | c) ^ d) + x[1]! + 0x85845dd1 + a) >>> 0, 21) + c) >>> 0;
    b = (rotl32((((~d | a) ^ c) + x[8]! + 0x6fa87e4f + b) >>> 0, 6) + a) >>> 0;
    d = (rotl32((((~c | b) ^ a) + x[15]! + 0xfe2ce6e0 + d) >>> 0, 10) + b) >>> 0;
    c = (rotl32((((~a | d) ^ b) + x[6]! + 0xa3014314 + c) >>> 0, 15) + d) >>> 0;
    a = (rotl32((((~b | c) ^ d) + x[13]! + 0x4e0811a1 + a) >>> 0, 21) + c) >>> 0;
    b = (rotl32((((~d | a) ^ c) + x[4]! + 0xf7537e82 + b) >>> 0, 6) + a) >>> 0;
    d = (rotl32((((~c | b) ^ a) + x[11]! + 0xbd3af235 + d) >>> 0, 10) + b) >>> 0;
    c = (rotl32((((~a | d) ^ b) + x[2]! + 0x2ad7d2bb + c) >>> 0, 15) + d) >>> 0;
    a = (rotl32((((~b | c) ^ d) + x[9]! + 0xeb86d391 + a) >>> 0, 21) + c) >>> 0;

    state[0] = (state[0]! + b) >>> 0;
    state[1] = (state[1]! + a) >>> 0;
    state[2] = (state[2]! + c) >>> 0;
    state[3] = (state[3]! + d) >>> 0;
  };

  const fullBlocks = Math.floor(data.byteLength / 64);
  for (let i = 0; i < fullBlocks; i++) {
    processBlock(data, i * 64);
  }

  const tail = data.subarray(fullBlocks * 64);
  let padLen = 64 - ((tail.byteLength + 8) % 64);
  if (padLen === 0) padLen = 64;
  const padded = new Uint8Array(tail.byteLength + padLen + 8);
  padded.set(tail, 0);
  padded[tail.byteLength] = 0x80;
  const bitLen = BigInt(data.byteLength) * 8n;
  new DataView(padded.buffer).setBigUint64(padded.byteLength - 8, bitLen, true);

  for (let i = 0; i < padded.byteLength; i += 64) {
    processBlock(padded, i);
  }

  return state;
}

async function exportScelDocument(
  doc: DictDocument,
  options?: Record<string, unknown>,
): Promise<Uint8Array> {
  const meta = doc.docMeta ?? {};
  const dictName =
    typeof options?.dictName === 'string' && options.dictName.trim()
      ? options.dictName.trim()
      : meta.title?.trim() || 'dictx 导出词库';
  const category =
    typeof options?.category === 'string' && options.category.trim()
      ? options.category.trim()
      : meta.category?.trim() || '本地';
  const description =
    typeof options?.description === 'string' && options.description.trim()
      ? options.description.trim()
      : meta.description?.trim() || '由 dictx 转换生成的细胞词库';
  const mergeHomophones = options?.mergeHomophones !== false;
  const unknownSyllableMode = options?.unknownSyllable === 'skip' ? 'skip' : 'phrase';

  const writer = new BinaryWriter();
  writer.writeZeros(SCEL_HEADER_SIZE);

  // 写入标准 413 拼音表
  writer.writeUint32(DEFAULT_PINYIN_LIST.length);
  for (let i = 0; i < DEFAULT_PINYIN_LIST.length; i++) {
    const pyBytes = encodeUtf16Le(DEFAULT_PINYIN_LIST[i]!);
    writer.writeUint16(i);
    writer.writeUint16(pyBytes.byteLength);
    writer.writeBytes(pyBytes);
  }

  // 构建标准拼音同音分组 + 原生短语区条目（严禁静默落回 index 0 / 'a'）
  const groups: Array<{
    syllableIds: number[];
    items: Array<{ word: string; freq: number }>;
  }> = [];
  const groupByKey = new Map<string, number>();
  const phraseItems: Array<
    | { kind: 'pinyin'; syllableIds: number[]; word: string }
    | { kind: 'custom'; code: string; word: string }
  > = [];
  const blacklistWords: string[] = [];

  for (const entry of doc.entries) {
    if (!entry.word) continue;
    if (entry.section === 'deleted') continue;
    if (entry.section === 'blacklist') {
      blacklistWords.push(entry.word);
      continue;
    }

    const rawCode = entry.code.trim();
    const syllables = rawCode
      ? rawCode.split(/['\s]+/).filter(Boolean)
      : entry.pinyin && entry.pinyin.length > 0
        ? entry.pinyin
        : [];
    if (syllables.length === 0) continue;

    const resolvedIds: number[] = [];
    let allValidPinyin = true;
    for (const s of syllables) {
      const idx = resolveSogouPinyinIndex(s);
      if (idx === undefined) {
        allValidPinyin = false;
        break;
      }
      resolvedIds.push(idx);
    }

    if (entry.section === 'phrase' || !allValidPinyin) {
      if (unknownSyllableMode === 'skip' && entry.section !== 'phrase') {
        continue;
      }
      if (allValidPinyin) {
        phraseItems.push({ kind: 'pinyin', syllableIds: resolvedIds, word: entry.word });
      } else {
        const cleanTrigger = rawCode.replaceAll(/['\s]+/g, '');
        if (cleanTrigger) {
          phraseItems.push({ kind: 'custom', code: cleanTrigger, word: entry.word });
        }
      }
      continue;
    }

    const item = { word: entry.word, freq: Math.max(1, Math.round(entry.frequency ?? 1)) };
    if (mergeHomophones) {
      const key = resolvedIds.join(',');
      const existingIdx = groupByKey.get(key);
      if (existingIdx !== undefined) {
        groups[existingIdx]!.items.push(item);
        continue;
      }
      groupByKey.set(key, groups.length);
    }

    groups.push({ syllableIds: resolvedIds, items: [item] });
  }

  let codeCount = 0;
  let wordCount = 0;
  let codeSize = 0;
  let wordSize = 0;
  const examples: string[] = [];

  // 1. 写入标准拼音词条区
  for (const g of groups) {
    for (let start = 0; start < g.items.length; start += 65535) {
      const chunk = g.items.slice(start, start + 65535);
      writer.writeUint16(chunk.length);
      writer.writeUint16(g.syllableIds.length * 2);
      for (const id of g.syllableIds) {
        writer.writeUint16(id);
      }
      codeSize += g.syllableIds.length * 2 + 2;
      codeCount++;

      for (const item of chunk) {
        if (examples.length < 6) {
          examples.push(item.word);
        }
        const wordBytes = encodeUtf16Le(item.word);
        writer.writeUint16(wordBytes.byteLength);
        writer.writeBytes(wordBytes);
        writer.writeUint16(0x0a); // ext size = 10
        writer.writeUint32(item.freq);
        writer.writeZeros(6);

        wordSize += wordBytes.byteLength + 2;
        wordCount++;
      }
    }
  }

  // 2. 写入原生短语区（当有显式短语或表外音节分流项时）
  const phraseOffset = phraseItems.length > 0 ? writer.size : 0;
  for (const p of phraseItems) {
    if (examples.length < 6) examples.push(p.word);
    const info = new Uint8Array(17);
    info[2] = p.kind === 'pinyin' ? 0x01 : 0x00;
    writer.writeBytes(info);
    if (p.kind === 'pinyin') {
      writer.writeUint16(p.syllableIds.length * 2);
      for (const id of p.syllableIds) {
        writer.writeUint16(id);
      }
    } else {
      const codeBytes = encodeUtf16Le(p.code);
      writer.writeUint16(codeBytes.byteLength);
      writer.writeBytes(codeBytes);
    }
    const wordBytes = encodeUtf16Le(p.word);
    writer.writeUint16(wordBytes.byteLength);
    writer.writeBytes(wordBytes);
  }
  const phraseEndOffset = phraseItems.length > 0 ? writer.size : 0;
  const phraseSize = phraseEndOffset - phraseOffset;

  // 3. 写入黑名单删除词区（0x74..0x7F：数量 / 偏移 / 字节大小）
  const deltblOffset = blacklistWords.length > 0 ? writer.size : 0;
  for (const word of blacklistWords) {
    const wordBytes = encodeUtf16Le(word);
    writer.writeUint16(wordBytes.byteLength / 2);
    writer.writeBytes(wordBytes);
  }
  const deltblSize = blacklistWords.length > 0 ? writer.size - deltblOffset : 0;

  const out = writer.toUint8Array();
  const view = new DataView(out.buffer);

  // 魔数与头部基础信息
  out.set([0x40, 0x15, 0x00, 0x00, 0xd2, 0x6d, 0x53, 0x01, 0x01, 0x00, 0x00, 0x00], 0);

  // 计算并写入搜狗定制 MD5 校验和（覆盖 0x1540 之后的全部数据区，含短语区与黑名单区）
  const chksum = computeSogouMd5(out.subarray(SCEL_HEADER_SIZE));
  for (let i = 0; i < 4; i++) {
    view.setUint32(0x0c + i * 4, chksum[i]!, true);
  }

  // 写入随机词库 ID（0x1C）
  const randId = `L${Math.floor(10000 + Math.random() * 50000)}`;
  out.set(encodeUtf16Le(randId).subarray(0, 0x20), 0x1c);

  // 短语区头部偏移信息（0x5C..0x6F）
  if (phraseItems.length > 0) {
    view.setUint32(PHRASE_OFFSET, phraseItems.length, true);
    view.setUint32(PHRASE_OFFSET + 4, phraseOffset, true);
    view.setUint32(PHRASE_OFFSET + 8, phraseSize, true);
    view.setUint32(PHRASE_OFFSET + 16, phraseEndOffset, true);
  }

  // 黑名单区头部偏移信息（0x74..0x7F）
  if (blacklistWords.length > 0) {
    view.setUint32(DELTBL_OFFSET, blacklistWords.length, true);
    view.setUint32(DELTBL_OFFSET + 4, deltblOffset, true);
    view.setUint32(DELTBL_OFFSET + 8, deltblSize, true);
  }

  view.setUint32(TIMESTAMP_OFFSET, Math.floor(Date.now() / 1000), true);
  view.setUint32(ENTRY_OFFSET, codeCount, true);
  view.setUint32(ENTRY_OFFSET + 4, wordCount, true);
  view.setUint32(ENTRY_OFFSET + 8, codeSize, true);
  view.setUint32(ENTRY_OFFSET + 12, wordSize, true);

  // 写入名称、分类、描述与示例词
  out.set(encodeUtf16Le(dictName).subarray(0, 0x200), NAME_OFFSET);
  out.set(encodeUtf16Le(category).subarray(0, 0x200), CATEGORY_OFFSET);
  out.set(encodeUtf16Le(description).subarray(0, 0x400), DESC_OFFSET);
  out.set(encodeUtf16Le(examples.join('   ')).subarray(0, 0x200), EXAMPLE_OFFSET);

  return out;
}

async function exportScel(
  entries: DictEntry[],
  options?: Record<string, unknown>,
): Promise<Uint8Array> {
  return exportScelDocument(
    { entries, docMeta: {}, sectionStats: computeSectionStats(entries), notices: [] },
    options,
  );
}

export const sogouScelFormat: FormatPlugin = {
  meta: {
    id: 'scel',
    name: '搜狗细胞词库',
    category: 'pinyin',
    extensions: ['.scel'],
    isBinary: true,
    canImport: true,
    canExport: true,
    description: '搜狗拼音官方细胞词库二进制格式 (.scel，支持三分区解析、元数据回写与魔改 MD5)',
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
  importDocument: (data) => importScelDocument(data, 'scel'),
  exportDocument: exportScelDocument,
};

export const qqQcelFormat: FormatPlugin = {
  meta: {
    id: 'qcel',
    name: 'QQ 拼音细胞词库',
    category: 'pinyin',
    extensions: ['.qcel'],
    isBinary: true,
    canImport: true,
    canExport: true,
    description: 'QQ 拼音 v6 以上细胞词库二进制格式 (.qcel)',
  },
  sniff(head, filename) {
    if (startsWithBytes(head, SCEL_MAGIC) && filename.toLowerCase().endsWith('.qcel')) {
      return 0.99;
    }
    return 0;
  },
  import: importScel,
  export: exportScel,
  importDocument: (data) => importScelDocument(data, 'qcel'),
  exportDocument: exportScelDocument,
};
