import { createEntry, type DictEntry, toRunes } from '../../core/types.ts';
import { BinaryReader, decodeUtf16Le, encodeUtf16Le, startsWithBytes } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const MSPY_UDL_MAGIC = [0x55, 0xaa, 0x88, 0x81];

const MSPY_PINYIN_LIST = [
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
  'lve',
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
  'nve',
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
];

const MSPY_UDL_EXPORT_HEADER = [
  0x55, 0xaa, 0x88, 0x81, 0x02, 0x00, 0x60, 0x00, 0x55, 0xaa, 0x55, 0xaa,
];
const MSPY_UDL_BASE = 0x2400;
const MSPY_UDL_SLOT_SIZE = 60;
const MSPY_UDL_MAX_ENTRIES = 20000;

const MSPY_PINYIN_MAP: Map<string, number> = (() => {
  const m = new Map<string, number>();
  for (let i = 0; i < MSPY_PINYIN_LIST.length; i++) {
    m.set(MSPY_PINYIN_LIST[i]!, i);
  }
  return m;
})();

function resolveMspySyllableIndex(raw: string): number | undefined {
  let py = raw.trim().toLowerCase().replace(/ü/g, 'v').replace(/[1-5]/g, '');
  if (py === 'lue') py = 'lve';
  else if (py === 'nue') py = 'nve';
  else if (py === 'lu:') py = 'lv';
  else if (py === 'nu:') py = 'nv';
  return MSPY_PINYIN_MAP.get(py);
}

function extractMspySyllables(e: DictEntry): string[] {
  if (e.pinyin && e.pinyin.length > 0) return e.pinyin;
  if (e.cols?.py?.[0]) return e.cols.py[0].split(/['\s]+/).filter(Boolean);
  const raw = e.code.trim();
  if (!raw) return [];
  return raw.split(/['\s]+/).filter(Boolean);
}

export const msPinyinUdlFormat: FormatPlugin = {
  meta: {
    id: 'ms_pinyin_udl',
    name: '微软拼音自学习词汇',
    ecosystem: 'microsoft',
    category: 'pinyin',
    extensions: ['.dat'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description: 'Windows 微软拼音用户自学习词库 (ChsPinyinUDL.dat，2~12 字、上限 20000 条)',
    spec: {
      paradigm: 'user_memory',
      codeSpec: { kind: 'syllable_pinyin', required: true, separator: "'", umlaut: 'v' },
      orderSpec: {
        mechanism: 'user_decay',
        supportsFrequency: true,
        supportsRank: false,
        requiresCodeSort: false,
      },
      wordSpec: { minLen: 2, maxLen: 12 },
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
    if (startsWithBytes(head, MSPY_UDL_MAGIC)) {
      return filename.toLowerCase().endsWith('.dat') ? 0.99 : 0.94;
    }
    return 0;
  },
  async import(data) {
    const r = new BinaryReader(data);
    r.seek(0x0c);
    const count = r.readUint32();
    const entries: DictEntry[] = [];

    for (let i = 0; i < count; i++) {
      const slotOffset = 0x2400 + 60 * i;
      if (slotOffset + 60 > data.length) break;
      const slot = data.subarray(slotOffset, slotOffset + 60);
      const wordLen = slot[10]!;
      if (wordLen === 0 || wordLen > 12) continue;

      const pyStart = 12 + wordLen * 2;
      const word = decodeUtf16Le(slot.subarray(12, pyStart));
      const view = new DataView(slot.buffer, slot.byteOffset, slot.byteLength);

      const pinyin: string[] = [];
      for (let j = 0; j < wordLen && pyStart + 2 * j + 2 <= 60; j++) {
        const idx = view.getUint16(pyStart + 2 * j, true);
        if (idx < MSPY_PINYIN_LIST.length) {
          pinyin.push(MSPY_PINYIN_LIST[idx]!);
        }
      }

      if (word) {
        entries.push(
          createEntry(word, {
            pinyin,
            code: pinyin.join("'"),
            frequency: 1,
            codeKind: 'pinyin',
          }),
        );
      }
    }

    return entries;
  },
  async export(entries) {
    const valid: Array<{ word: string; indices: number[] }> = [];
    for (const e of entries) {
      if (valid.length >= MSPY_UDL_MAX_ENTRIES) break;
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      if (e.word.length < 2 || e.word.length > 12) continue;
      if (toRunes(e.word).length !== e.word.length) continue;

      const syls = extractMspySyllables(e);
      if (syls.length !== e.word.length) continue;

      const indices: number[] = [];
      let ok = true;
      for (const s of syls) {
        const idx = resolveMspySyllableIndex(s);
        if (idx === undefined) {
          ok = false;
          break;
        }
        indices.push(idx);
      }
      if (ok) {
        valid.push({ word: e.word, indices });
      }
    }

    const rawSize = MSPY_UDL_BASE + valid.length * MSPY_UDL_SLOT_SIZE;
    const alignedSize = Math.ceil(rawSize / 1024) * 1024;
    const buf = new Uint8Array(alignedSize);
    const view = new DataView(buf.buffer);

    buf.set(MSPY_UDL_EXPORT_HEADER, 0);
    view.setUint32(12, valid.length, true);
    view.setUint32(16, 0, true);
    view.setUint32(20, Math.floor(Date.now() / 1000) >>> 0, true);

    for (let i = 0; i < valid.length; i++) {
      const item = valid[i]!;
      const off = MSPY_UDL_BASE + i * MSPY_UDL_SLOT_SIZE;
      view.setUint16(off, (i + 0x6d1b) & 0xffff, true);
      buf[off + 2] = 0x1a;
      buf[off + 3] = 0x26;
      buf[off + 9] = 0x04;
      buf[off + 10] = item.word.length;
      buf[off + 11] = 0x5a;

      const wordBytes = encodeUtf16Le(item.word);
      buf.set(wordBytes, off + 12);

      const pyStart = off + 12 + wordBytes.byteLength;
      for (let j = 0; j < item.indices.length; j++) {
        view.setUint16(pyStart + j * 2, item.indices[j]!, true);
      }
    }

    return buf;
  },
};
