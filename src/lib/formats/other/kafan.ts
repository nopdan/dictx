import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const KAFAN_PINYIN_LIST = [
  ' ',
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'h',
  'i',
  'j',
  'k',
  'l',
  'm',
  'n',
  'o',
  'p',
  'q',
  'r',
  's',
  't',
  'u',
  'v',
  'w',
  'x',
  'y',
  'z',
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
  'lun',
  'luo',
  'lv',
  'lve',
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
  'nia',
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
  'nun',
  'nuo',
  'nv',
  'nve',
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
];

const utf8Decoder = new TextDecoder('utf-8');
const END_MARKER_A = [4, 0, 0, 0, 3, 0, 1, 0];
const END_MARKER_B = [0, 0, 0, 0, 3, 0, 1, 0];

function eqBytes(a: Uint8Array, b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function decodeSizeField(raw: number): number | null {
  const low = raw % 0x10;
  if (low === 2) return Math.floor(raw / 0x10) * 2 - 1;
  if (low === 0x0a) return Math.floor(raw / 0x10) * 2;
  return null;
}

function detectProtoDict(head: Uint8Array): { offset: number; isPinyin: boolean; isWubi: boolean } {
  const checkAt = (off: number): boolean => {
    if (head.length < off + 10) return false;
    return utf8Decoder.decode(head.subarray(off, off + 10)) === 'ProtoDict1';
  };
  let offset = -1;
  if (checkAt(0x48)) offset = 0x48;
  else if (checkAt(0x68)) offset = 0x68;
  if (offset === -1) return { offset: -1, isPinyin: false, isWubi: false };

  const asciiChunk = utf8Decoder.decode(head.subarray(0, Math.min(head.length, 512)));
  const isPinyin = asciiChunk.includes('kf_pinyin');
  const isWubi = asciiChunk.includes('wubi86') || asciiChunk.includes('wubi');
  return { offset, isPinyin, isWubi };
}

export const kafanWubiBakFormat: FormatPlugin = {
  meta: {
    id: 'kafan_wubi_bak',
    name: '卡饭五笔备份',
    ecosystem: 'other',
    category: 'wubi',
    extensions: ['.dict'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L2',
    description: '卡饭输入法五笔备份词库 (.dict)',
    spec: {
      paradigm: 'table_code',
      codeSpec: { kind: 'shape_code', required: true, separator: '', umlaut: 'any' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason: '卡饭五笔私有备份格式，仅支持解析',
      },
    },
  },
  sniff(head, filename) {
    const info = detectProtoDict(head);
    if (info.offset === -1) return 0;
    const lower = filename.toLowerCase();
    if (info.isWubi || filename.includes('五笔') || lower.includes('wubi')) return 0.98;
    return info.isPinyin || filename.includes('拼音') || lower.includes('pinyin') ? 0 : 0.7;
  },
  async import(data) {
    const r = new BinaryReader(data);
    r.seek(0x48);
    const head = utf8Decoder.decode(r.readBytes(0x10));
    if (!head.startsWith('ProtoDict1')) {
      throw new Error('无效的卡饭五笔备份文件头（期望 ProtoDict1）');
    }

    const entries: DictEntry[] = [];
    while (r.remaining > 0x28) {
      const peek = utf8Decoder.decode(r.readBytes(8));
      if (!peek.startsWith('wubi86')) {
        r.skip(-8);
      }

      const codeBytes: number[] = [];
      while (r.remaining >= 8) {
        const tmp = r.readBytes(8);
        if (eqBytes(tmp, END_MARKER_A)) {
          r.skip(0x20);
          break;
        }
        if (eqBytes(tmp, END_MARKER_B)) {
          r.skip(0x18);
          break;
        }
        for (let i = 0; i < tmp.length; i++) codeBytes.push(tmp[i]!);
      }

      let code = '';
      for (let i = codeBytes.length % 0x28; i < codeBytes.length; i += 0x28) {
        code += String.fromCharCode(codeBytes[i]!);
      }

      if (r.remaining < 8) break;
      const mark = r.readUint32();
      if (mark !== 1) r.skip(8);
      if (r.remaining < 4) break;

      const size = decodeSizeField(r.readUint32());
      if (size === null || size <= 0 || size > r.remaining) break;

      const wordBytes = r.readBytes(size);
      if (wordBytes.length % 8 !== 0) {
        r.skip(8 - (wordBytes.length % 8));
      }
      const word = utf8Decoder.decode(wordBytes);
      if (word) {
        entries.push(createEntry(word, { code, codeKind: 'shape' }));
      }
    }
    return entries;
  },
};

export const kafanPinyinBakFormat: FormatPlugin = {
  meta: {
    id: 'kafan_pinyin_bak',
    name: '卡饭拼音备份',
    ecosystem: 'other',
    category: 'pinyin',
    extensions: ['.dict'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L2',
    description: '卡饭输入法拼音备份词库 (.dict)',
    spec: {
      paradigm: 'user_memory',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'freq_desc',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: {},
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: [] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
        exportLimitationReason: '卡饭输入法私有备份格式，仅支持解析',
      },
    },
  },
  sniff(head, filename) {
    const info = detectProtoDict(head);
    if (info.offset === -1) return 0;
    const lower = filename.toLowerCase();
    if (info.isPinyin || filename.includes('拼音') || lower.includes('pinyin')) return 0.98;
    return info.isWubi || filename.includes('五笔') || lower.includes('wubi') ? 0 : 0.7;
  },
  async import(data) {
    const r = new BinaryReader(data);
    let offset = 0x48;
    r.seek(0x48);
    if (!utf8Decoder.decode(r.readBytes(0x10)).startsWith('ProtoDict1')) {
      offset = 0x68;
      r.seek(0x68);
      if (!utf8Decoder.decode(r.readBytes(0x10)).startsWith('ProtoDict1')) {
        throw new Error('无效的卡饭拼音备份文件头');
      }
    }
    r.seek(offset + 0x10);

    const entries: DictEntry[] = [];
    while (r.remaining > 0x28) {
      const peek = utf8Decoder.decode(r.readBytes(0x10));
      if (!peek.startsWith('kf_pinyin')) {
        r.skip(-0x10);
      }

      const codeBytes: number[] = [];
      while (r.remaining >= 8) {
        const tmp = r.readBytes(8);
        if (eqBytes(tmp, END_MARKER_A)) {
          r.skip(0x20);
          break;
        }
        if (eqBytes(tmp, END_MARKER_B)) {
          r.skip(0x18);
          break;
        }
        for (let i = 0; i < tmp.length; i++) codeBytes.push(tmp[i]!);
      }

      const pinyin: string[] = [];
      for (let i = codeBytes.length % 0x28; i + 4 <= codeBytes.length; i += 0x28) {
        const idx =
          (codeBytes[i]! |
            (codeBytes[i + 1]! << 8) |
            (codeBytes[i + 2]! << 16) |
            (codeBytes[i + 3]! << 24)) >>>
          0;
        const py = KAFAN_PINYIN_LIST[idx];
        if (py && py !== ' ') {
          pinyin.push(py);
        }
      }

      if (r.remaining < 8) break;
      const mark = r.readUint32();
      if (mark !== 1) r.skip(8);
      if (r.remaining < 4) break;

      const size = decodeSizeField(r.readUint32());
      if (size === null || size <= 0 || size > r.remaining) break;

      const wordBytes = r.readBytes(size);
      if (wordBytes.length % 8 !== 0) {
        r.skip(8 - (wordBytes.length % 8));
      }
      const word = utf8Decoder.decode(wordBytes);
      if (word) {
        entries.push(
          createEntry(word, {
            pinyin,
            code: pinyin.join("'"),
            codeKind: 'pinyin',
          }),
        );
      }
    }
    return entries;
  },
};
