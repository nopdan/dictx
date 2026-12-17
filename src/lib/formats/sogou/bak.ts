import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader, decodeUtf16Le, startsWithAscii } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const SOGOU_BAK_PINYIN = [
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
  'ten',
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
  '#',
];

const DATA_TYPE_SIZE_MAP = [4, 1, 1, 2, 1, 2, 2, 4, 4, 8, 4, 4, 4, 0, 0, 0];
const DATA_TYPE_HASH_SIZE_MAP = [0, 27, 414, 512, -1, -1, 512, 0];

interface KeyItem {
  dictTypedef: number;
  dataTypes: number[];
  attributeIndex: number;
  keyDataIndex: number;
  dataIndex: number;
}

interface AttributeItem {
  count: number;
  dataStoreIndex: number;
  reserved2: number;
}

interface HeaderItem {
  offset: number;
  dataSize: number;
  usedDataSize: number;
}

function readHeader(r: BinaryReader): HeaderItem {
  return {
    offset: r.readUint32(),
    dataSize: r.readUint32(),
    usedDataSize: r.readUint32(),
  };
}

function importV3(data: Uint8Array): DictEntry[] {
  const r = new BinaryReader(data);
  r.seek(4 + 12);
  r.readUint32(); // fileSize
  r.skip(36);

  const idxBegin = r.readUint32();
  r.readUint32(); // idxSize
  const wordCount = r.readUint32();
  const dictBegin = r.readUint32();

  const entries: DictEntry[] = [];
  for (let i = 0; i < wordCount && idxBegin + 4 * i + 4 <= data.length; i++) {
    r.seek(idxBegin + 4 * i);
    const relOffset = r.readUint32();
    const pos = dictBegin + relOffset;
    if (pos + 11 > data.length) continue;

    r.seek(pos);
    const freq = r.readUint16();
    r.readUint16(); // unknown
    r.skip(5);

    const pyLen = Math.floor(r.readUint16() / 2);
    const pinyin: string[] = [];
    for (let j = 0; j < pyLen && r.remaining >= 2; j++) {
      const idx = r.readUint16();
      if (idx < SOGOU_BAK_PINYIN.length) {
        pinyin.push(SOGOU_BAK_PINYIN[idx]!);
      }
    }

    if (r.remaining < 4) continue;
    r.readUint16(); // total size
    const wordSize = r.readUint16();
    const word = r.readUtf16Le(wordSize);
    if (word) {
      entries.push(
        createEntry(word, {
          pinyin,
          code: pinyin.join("'"),
          frequency: freq || undefined,
          codeKind: 'pinyin',
        }),
      );
    }
  }
  return entries;
}

function decryptWordV2(
  r: BinaryReader,
  offset: number,
  encKey: number,
  param2: number,
  param3: number,
): string {
  const key1 = ((encKey + param2) << 2) >>> 0;
  const key2 = ((encKey + param3) << 2) >>> 0;
  const xorKey = (key1 + key2) & 0xffff;

  r.seek(offset);
  const charCount = Math.floor(r.readUint16() / 2);
  const out = new Uint8Array(charCount * 2);
  const shift = param2 % 8;

  for (let i = 0; i < charCount && r.remaining >= 2; i++) {
    const encChar = r.readUint16();
    const rotated = (((encChar << (16 - shift)) | (encChar >>> shift)) & 0xffff) >>> 0;
    const dec = (rotated ^ xorKey) & 0xffff;
    out[i * 2] = dec & 0xff;
    out[i * 2 + 1] = (dec >>> 8) & 0xff;
  }
  return decodeUtf16Le(out);
}

function importV2(data: Uint8Array): DictEntry[] {
  if (data.length < 80) {
    throw new Error('文件太小，不是有效的搜狗备份 v2 格式');
  }

  const r = new BinaryReader(data);
  r.readUint32(); // fileSize
  r.readUint32(); // checksum
  const keyCount = r.readUint32();
  const attrCount = r.readUint32();
  const aintCount = r.readUint32();

  if (keyCount === 0 || keyCount > 32 || attrCount > 32) {
    throw new Error('无效的搜狗备份 v2 文件头');
  }

  const keyItems: KeyItem[] = [];
  for (let i = 0; i < keyCount; i++) {
    const dictTypedef = r.readUint16();
    if (dictTypedef >= 100) {
      throw new Error(`搜狗备份 v2 键项定义异常: ${dictTypedef}`);
    }
    const dtCount = r.readUint16();
    const dataTypes: number[] = [];
    for (let j = 0; j < dtCount; j++) {
      const dt = r.readUint16();
      if (dt >= 16) throw new Error(`数据类型异常: ${dt}`);
      dataTypes.push(dt);
    }
    const attributeIndex = r.readUint32();
    const keyDataIndex = r.readUint32();
    const dataIndex = r.readUint32();
    r.readUint32(); // reserved
    keyItems.push({ dictTypedef, dataTypes, attributeIndex, keyDataIndex, dataIndex });
  }

  const attributeItems: AttributeItem[] = [];
  for (let i = 0; i < attrCount; i++) {
    const count = r.readUint32();
    r.readUint32(); // reserved1
    const dataStoreIndex = r.readUint32();
    const reserved2 = r.readUint32();
    attributeItems.push({ count, dataStoreIndex, reserved2 });
  }

  r.skip(aintCount * 4);

  // 数据段头
  r.readUint32(); // b2Ver
  r.readUint32(); // b2Format
  r.readUint32(); // size2
  const indexHeaderCount = r.readUint32();
  const attrHeaderCount = r.readUint32();
  const dataStoreCount = r.readUint32();

  const indexHeaders: HeaderItem[] = [];
  for (let i = 0; i < indexHeaderCount; i++) indexHeaders.push(readHeader(r));
  const attributeHeaders: HeaderItem[] = [];
  for (let i = 0; i < attrHeaderCount; i++) attributeHeaders.push(readHeader(r));
  const dataStoreHeaders: HeaderItem[] = [];
  for (let i = 0; i < dataStoreCount; i++) dataStoreHeaders.push(readHeader(r));

  const baseDataOffset = r.pos;

  // 提取末尾加密参数
  const tailView = new DataView(data.buffer, data.byteOffset + data.length - 0x14, 8);
  const param2 = tailView.getUint32(0, true);
  const param3 = tailView.getUint32(4, true);

  // 计算派生尺寸
  const baseHashSizes: number[] = [];
  const dataTypeSizes: number[] = [];
  const attributeSizes = new Array<number>(attributeItems.length).fill(0);

  for (let k = 0; k < keyItems.length; k++) {
    const ki = keyItems[k]!;
    let size = (ki.dictTypedef >>> 2) & 4;
    const maskedType = ki.dictTypedef & 0xffffff8f;
    baseHashSizes.push(k === 0 ? 500 : (DATA_TYPE_HASH_SIZE_MAP[maskedType] ?? 0));

    const attrItem = attributeItems[ki.attributeIndex]!;
    const nonAttrCount = ki.dataTypes.length - attrItem.count;
    for (let j = 0; j < nonAttrCount; j++) {
      if (j > 0 || maskedType !== 4) {
        size += DATA_TYPE_SIZE_MAP[ki.dataTypes[j]!] ?? 0;
      }
    }
    if ((ki.dictTypedef & 0x60) > 0) size += 4;
    size += 4;
    dataTypeSizes.push(size);

    let attrSize = 0;
    for (let j = nonAttrCount; j < ki.dataTypes.length; j++) {
      attrSize += DATA_TYPE_SIZE_MAP[ki.dataTypes[j]!] ?? 0;
    }
    if ((ki.dictTypedef & 0x40) === 0) attrSize += 4;
    attributeSizes[ki.attributeIndex] = attrSize;
  }

  // 遍历哈希桶提取属性数据对
  const ki0 = keyItems[0]!;
  const attrHdr = attributeHeaders[ki0.attributeIndex]!;
  const maxChain = attrHdr.usedDataSize === 0 ? attrHdr.dataSize : attrHdr.usedDataSize;
  const hashStoreCount = baseHashSizes[0]!;
  const dtSize0 = dataTypeSizes[0]!;
  const idxHdr0 = indexHeaders[0]!;
  const attrSize0 = attributeSizes[ki0.attributeIndex]!;
  const keyDataStoreOffset = dataStoreHeaders[ki0.keyDataIndex]!.offset;
  const wordDataStoreOffset =
    dataStoreHeaders[attributeItems[ki0.attributeIndex]!.dataStoreIndex]!.offset;

  const entries: DictEntry[] = [];
  for (let i = 0; i < hashStoreCount; i++) {
    const bucketPos = baseDataOffset + 8 * i;
    if (bucketPos + 8 > data.length) break;
    r.seek(bucketPos);
    const hashStoreOffset = r.readUint32();
    const hashStoreEntryCount = r.readUint32();

    for (let j = 0; j < hashStoreEntryCount; j++) {
      const idxEntryOffset = baseDataOffset + idxHdr0.offset + hashStoreOffset + dtSize0 * j;
      if (idxEntryOffset + dtSize0 > data.length) break;

      r.seek(idxEntryOffset + dtSize0 - 4);
      let nextOffset = r.readUint32();

      for (let step = 0; step < maxChain; step++) {
        if (nextOffset === 0xffffffff) break;
        const attrDataOffset = baseDataOffset + attrHdr.offset + nextOffset;
        if (attrDataOffset + 22 > data.length) break;

        // 读取拼音
        r.seek(idxEntryOffset);
        const pyPos = r.readUint32();
        const pyOffset = baseDataOffset + keyDataStoreOffset + pyPos;
        r.seek(pyOffset);
        const pyCount = Math.floor(r.readUint16() / 2);
        const pinyin: string[] = [];
        for (let p = 0; p < pyCount && r.remaining >= 2; p++) {
          const idx = r.readUint16();
          if (idx < SOGOU_BAK_PINYIN.length) {
            pinyin.push(SOGOU_BAK_PINYIN[idx]!);
          }
        }

        // 读取词条属性并解密
        r.seek(attrDataOffset);
        const textOffset = r.readUint32();
        const frequency = r.readUint16();
        r.readUint16(); // attrFlag
        r.readUint32(); // reserved1
        const encKey = r.readUint16();

        const wordOffset = baseDataOffset + wordDataStoreOffset + textOffset;
        const word = decryptWordV2(r, wordOffset, encKey, param2, param3);
        if (word) {
          entries.push(
            createEntry(word, {
              pinyin,
              code: pinyin.join("'"),
              frequency: frequency || undefined,
              codeKind: 'pinyin',
            }),
          );
        }

        r.seek(attrDataOffset + attrSize0 - 4);
        nextOffset = r.readUint32();
      }
    }
  }

  return entries;
}

export const sogouBakFormat: FormatPlugin = {
  meta: {
    id: 'sogou_bak',
    name: '搜狗拼音备份',
    ecosystem: 'sogou',
    category: 'pinyin',
    extensions: ['.bin'],
    isBinary: true,
    canImport: true,
    canExport: false,
    verificationTier: 'L3',
    description: '搜狗拼音个人词库备份二进制格式（支持 v2 加密版与 v3 SGPU 版）',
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
        exportLimitationReason: '搜狗私有加密/校验备份容器，仅支持安全解析提取',
      },
    },
  },
  sniff(head, filename) {
    if (startsWithAscii(head, 'SGPU')) return 0.99;
    if (head.length >= 24 && filename.toLowerCase().endsWith('.bin')) {
      const view = new DataView(head.buffer, head.byteOffset, 24);
      const keyCount = view.getUint32(8, true);
      const attrCount = view.getUint32(12, true);
      const typedef0 = view.getUint16(20, true);
      if (keyCount >= 1 && keyCount <= 16 && attrCount >= 1 && attrCount <= 16 && typedef0 < 100) {
        return 0.94;
      }
    }
    return 0;
  },
  async import(data) {
    if (startsWithAscii(data, 'SGPU')) {
      return importV3(data);
    }
    return importV2(data);
  },
};
