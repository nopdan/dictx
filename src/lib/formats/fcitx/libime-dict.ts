import { createEntry, type DictEntry } from '../../core/types.ts';
import { decodeUtf8Loose, encodeUtf8 } from '../core/binary.ts';
import { CedarFloatTrie } from '../core/codecs/cedar-trie.ts';
import { wrapZstdRawFrame, zstdDecompress } from '../core/codecs/zstd.ts';
import { extractEntrySyllables } from '../core/text.ts';
import type { FormatPlugin } from '../core/types.ts';
import { libimeWeightToRank, rankToLibimeWeight } from './libime-txt.ts';

const LIBIME_MAGIC = 0x000fc613;
const LIBIME_VERSION_V1 = 0x1;
const LIBIME_VERSION_V2 = 0x2;
const HANZI_SEP = 0x21; // '!'

const INITIAL_NAMES = [
  'B',
  'P',
  'M',
  'F',
  'D',
  'T',
  'N',
  'L',
  'G',
  'K',
  'H',
  'J',
  'Q',
  'X',
  'ZH',
  'CH',
  'SH',
  'R',
  'Z',
  'C',
  'S',
  'Y',
  'W',
  'Zero',
] as const;

const FINAL_NAMES = [
  'A',
  'AI',
  'AN',
  'ANG',
  'AO',
  'E',
  'EI',
  'EN',
  'ENG',
  'ER',
  'O',
  'ONG',
  'OU',
  'I',
  'IA',
  'IE',
  'IAO',
  'IU',
  'IAN',
  'IN',
  'IANG',
  'ING',
  'IONG',
  'U',
  'UA',
  'UO',
  'UAI',
  'UI',
  'UAN',
  'UN',
  'UANG',
  'V',
  'VE',
  'UE',
  'NG',
  'Zero',
  'Letter_A',
  'Letter_B',
  'Letter_C',
  'Letter_D',
  'Letter_E',
  'Letter_F',
  'Letter_G',
  'Letter_H',
  'Letter_I',
  'Letter_J',
  'Letter_K',
  'Letter_L',
  'Letter_M',
  'Letter_N',
  'Letter_O',
  'Letter_P',
  'Letter_Q',
  'Letter_R',
  'Letter_S',
  'Letter_T',
  'Letter_U',
  'Letter_V',
  'Letter_W',
  'Letter_X',
  'Letter_Y',
  'Letter_Z',
] as const;

const INITIAL_CODE_BY_NAME = new Map<string, number>(INITIAL_NAMES.map((n, i) => [n, 65 + i]));
const FINAL_CODE_BY_NAME = new Map<string, number>(FINAL_NAMES.map((n, i) => [n, 65 + i]));
const INITIAL_STRINGS = INITIAL_NAMES.map((n) => (n === 'Zero' ? '' : n.toLowerCase()));
const FINAL_STRINGS = FINAL_NAMES.map((n) => {
  if (n === 'Zero') return '';
  if (n.startsWith('Letter_')) return n.slice(7);
  return n.toLowerCase();
});

const LIBIME_PINYIN_DATA =
  'zuo:Z:UO,zun:Z:UN,zui:Z:UI,zuan:Z:UAN,zu:Z:U,zou:Z:OU,zong:Z:ONG,zi:Z:I,zhuo:ZH:UO,zhun:ZH:UN,zhui:ZH:UI,' +
  'zhuang:ZH:UANG,zhuan:ZH:UAN,zhuai:ZH:UAI,zhua:ZH:UA,zhu:ZH:U,zhou:ZH:OU,zhong:ZH:ONG,zhi:ZH:I,zheng:ZH:ENG,' +
  'zhen:ZH:EN,zhei:ZH:EI,zhe:ZH:E,zhao:ZH:AO,zhang:ZH:ANG,zhan:ZH:AN,zhai:ZH:AI,zha:ZH:A,zeng:Z:ENG,zen:Z:EN,' +
  'zei:Z:EI,ze:Z:E,zao:Z:AO,zang:Z:ANG,zan:Z:AN,zai:Z:AI,za:Z:A,yun:Y:UN,yue:Y:UE,yuan:Y:UAN,yu:Y:U,you:Y:OU,' +
  'yong:Y:ONG,yo:Y:O,ying:Y:ING,yin:Y:IN,yi:Y:I,ye:Y:E,yao:Y:AO,yang:Y:ANG,yan:Y:AN,ya:Y:A,xun:X:UN,xue:X:UE,' +
  'xuan:X:UAN,xu:X:U,xiu:X:IU,xiong:X:IONG,xing:X:ING,xin:X:IN,xie:X:IE,xiao:X:IAO,xiang:X:IANG,xian:X:IAN,' +
  'xia:X:IA,xi:X:I,wu:W:U,wo:W:O,wong:W:ONG,weng:W:ENG,wen:W:EN,wei:W:EI,wang:W:ANG,wan:W:AN,wai:W:AI,wa:W:A,' +
  'tuo:T:UO,tun:T:UN,tui:T:UI,tuan:T:UAN,tu:T:U,tou:T:OU,tong:T:ONG,ting:T:ING,tie:T:IE,tiao:T:IAO,tian:T:IAN,' +
  'ti:T:I,teng:T:ENG,tei:T:EI,te:T:E,tao:T:AO,tang:T:ANG,tan:T:AN,tai:T:AI,ta:T:A,suo:S:UO,sun:S:UN,sui:S:UI,' +
  'suan:S:UAN,su:S:U,sou:S:OU,song:S:ONG,si:S:I,shuo:SH:UO,shun:SH:UN,shui:SH:UI,shuang:SH:UANG,shuan:SH:UAN,' +
  'shuai:SH:UAI,shua:SH:UA,shu:SH:U,shou:SH:OU,shi:SH:I,sheng:SH:ENG,shen:SH:EN,shei:SH:EI,she:SH:E,shao:SH:AO,' +
  'shang:SH:ANG,shan:SH:AN,shai:SH:AI,sha:SH:A,seng:S:ENG,sen:S:EN,se:S:E,sao:S:AO,sang:S:ANG,san:S:AN,sai:S:AI,' +
  'sa:S:A,rua:R:UA,r:R:Zero,ruo:R:UO,run:R:UN,rui:R:UI,ruan:R:UAN,ru:R:U,rou:R:OU,rong:R:ONG,ri:R:I,reng:R:ENG,' +
  'ren:R:EN,re:R:E,rao:R:AO,rang:R:ANG,ran:R:AN,qun:Q:UN,que:Q:UE,quan:Q:UAN,qu:Q:U,qiu:Q:IU,qiong:Q:IONG,' +
  'qing:Q:ING,qin:Q:IN,qie:Q:IE,qiao:Q:IAO,qiang:Q:IANG,qian:Q:IAN,qia:Q:IA,qi:Q:I,pu:P:U,pou:P:OU,po:P:O,' +
  'ping:P:ING,pin:P:IN,pie:P:IE,piao:P:IAO,pian:P:IAN,pi:P:I,peng:P:ENG,pen:P:EN,pei:P:EI,pao:P:AO,pang:P:ANG,' +
  'pan:P:AN,pai:P:AI,pa:P:A,ou:Zero:OU,o:Zero:O,nve:N:VE,nv:N:V,nuo:N:UO,nun:N:UN,nuan:N:UAN,nu:N:U,nou:N:OU,' +
  'nong:N:ONG,niu:N:IU,ning:N:ING,nia:N:IA,nin:N:IN,nie:N:IE,niao:N:IAO,niang:N:IANG,nian:N:IAN,ni:N:I,' +
  'ng:Zero:NG,neng:N:ENG,nen:N:EN,nei:N:EI,ne:N:E,nao:N:AO,nang:N:ANG,nan:N:AN,nai:N:AI,na:N:A,n:N:Zero,mu:M:U,' +
  'mou:M:OU,mo:M:O,miu:M:IU,ming:M:ING,min:M:IN,mie:M:IE,miao:M:IAO,mian:M:IAN,mi:M:I,meng:M:ENG,men:M:EN,' +
  'mei:M:EI,me:M:E,mao:M:AO,mang:M:ANG,man:M:AN,mai:M:AI,ma:M:A,m:M:Zero,lve:L:VE,lv:L:V,luo:L:UO,lun:L:UN,' +
  'luan:L:UAN,lu:L:U,lou:L:OU,long:L:ONG,lo:L:O,liu:L:IU,ling:L:ING,lin:L:IN,lie:L:IE,liao:L:IAO,liang:L:IANG,' +
  'lian:L:IAN,lia:L:IA,li:L:I,leng:L:ENG,lei:L:EI,le:L:E,lao:L:AO,lang:L:ANG,lan:L:AN,lai:L:AI,la:L:A,kuo:K:UO,' +
  'kun:K:UN,kui:K:UI,kuang:K:UANG,kuan:K:UAN,kuai:K:UAI,kua:K:UA,ku:K:U,kou:K:OU,kong:K:ONG,keng:K:ENG,ken:K:EN,' +
  'kei:K:EI,ke:K:E,kao:K:AO,kang:K:ANG,kan:K:AN,kai:K:AI,ka:K:A,jun:J:UN,jue:J:UE,juan:J:UAN,ju:J:U,jiu:J:IU,' +
  'jiong:J:IONG,jing:J:ING,jin:J:IN,jie:J:IE,jiao:J:IAO,jiang:J:IANG,jian:J:IAN,jia:J:IA,ji:J:I,huo:H:UO,' +
  'hun:H:UN,hui:H:UI,huang:H:UANG,huan:H:UAN,huai:H:UAI,hua:H:UA,hu:H:U,hou:H:OU,hong:H:ONG,heng:H:ENG,hen:H:EN,' +
  'hei:H:EI,he:H:E,hao:H:AO,hang:H:ANG,han:H:AN,hai:H:AI,ha:H:A,guo:G:UO,gun:G:UN,gui:G:UI,guang:G:UANG,' +
  'guan:G:UAN,guai:G:UAI,gua:G:UA,gu:G:U,gou:G:OU,gong:G:ONG,geng:G:ENG,gen:G:EN,gei:G:EI,ge:G:E,gao:G:AO,' +
  'gang:G:ANG,gan:G:AN,gai:G:AI,ga:G:A,fu:F:U,fou:F:OU,fo:F:O,fiao:F:IAO,feng:F:ENG,fen:F:EN,fei:F:EI,fang:F:ANG,' +
  'fan:F:AN,fa:F:A,er:Zero:ER,eng:Zero:ENG,en:Zero:EN,ei:Zero:EI,e:Zero:E,duo:D:UO,dun:D:UN,dui:D:UI,duan:D:UAN,' +
  'du:D:U,dou:D:OU,dong:D:ONG,diu:D:IU,ding:D:ING,din:D:IN,die:D:IE,diao:D:IAO,dian:D:IAN,dia:D:IA,di:D:I,' +
  'deng:D:ENG,den:D:EN,dei:D:EI,de:D:E,dao:D:AO,dang:D:ANG,dan:D:AN,dai:D:AI,da:D:A,cuo:C:UO,cun:C:UN,cui:C:UI,' +
  'cuan:C:UAN,cu:C:U,cou:C:OU,cong:C:ONG,ci:C:I,chuo:CH:UO,chun:CH:UN,chui:CH:UI,chuang:CH:UANG,chuan:CH:UAN,' +
  'chuai:CH:UAI,chua:CH:UA,chu:CH:U,chou:CH:OU,chong:CH:ONG,chi:CH:I,cheng:CH:ENG,chen:CH:EN,che:CH:E,chao:CH:AO,' +
  'chang:CH:ANG,chan:CH:AN,chai:CH:AI,cha:CH:A,ceng:C:ENG,cen:C:EN,ce:C:E,cao:C:AO,cang:C:ANG,can:C:AN,cai:C:AI,' +
  'ca:C:A,bu:B:U,bong:B:ONG,bo:B:O,bing:B:ING,bin:B:IN,bie:B:IE,biao:B:IAO,biang:B:IANG,bian:B:IAN,bi:B:I,' +
  'beng:B:ENG,ben:B:EN,bei:B:EI,bao:B:AO,bang:B:ANG,ban:B:AN,bai:B:AI,ba:B:A,ao:Zero:AO,ang:Zero:ANG,an:Zero:AN,' +
  'ai:Zero:AI,a:Zero:A,A:Zero:Letter_A,B:Zero:Letter_B,C:Zero:Letter_C,D:Zero:Letter_D,E:Zero:Letter_E,' +
  'F:Zero:Letter_F,G:Zero:Letter_G,H:Zero:Letter_H,I:Zero:Letter_I,J:Zero:Letter_J,K:Zero:Letter_K,' +
  'L:Zero:Letter_L,M:Zero:Letter_M,N:Zero:Letter_N,O:Zero:Letter_O,P:Zero:Letter_P,Q:Zero:Letter_Q,' +
  'R:Zero:Letter_R,S:Zero:Letter_S,T:Zero:Letter_T,U:Zero:Letter_U,V:Zero:Letter_V,W:Zero:Letter_W,' +
  'X:Zero:Letter_X,Y:Zero:Letter_Y,Z:Zero:Letter_Z,lue:L:VE,nue:N:VE';

const SYLLABLE_MAP = (() => {
  const m = new Map<string, readonly [number, number]>();
  for (const token of LIBIME_PINYIN_DATA.split(',')) {
    if (!token) continue;
    const [syl, ini, fin] = token.split(':');
    const ic = INITIAL_CODE_BY_NAME.get(ini!);
    const fc = FINAL_CODE_BY_NAME.get(fin!);
    if (syl && ic !== undefined && fc !== undefined) {
      m.set(syl, [ic, fc]);
    }
  }
  return m;
})();

function encodeLibimeSyllable(raw: string): readonly [number, number] | null {
  const s = raw.trim().replace(/ü/g, 'v').replace(/[1-5]/g, '');
  if (!s) return null;
  const direct = SYLLABLE_MAP.get(s) ?? SYLLABLE_MAP.get(s.toLowerCase());
  if (direct) return direct;
  const lower = s.toLowerCase();
  if (lower.endsWith('ue')) {
    return SYLLABLE_MAP.get(`${lower.slice(0, -2)}ve`) ?? null;
  }
  return null;
}

function decodeLibimeSyllable(initial: number, final: number): string {
  const iIdx = initial - 65;
  const fIdx = final - 65;
  const iStr = iIdx >= 0 && iIdx < INITIAL_STRINGS.length ? INITIAL_STRINGS[iIdx]! : '';
  const fStr = fIdx >= 0 && fIdx < FINAL_STRINGS.length ? FINAL_STRINGS[fIdx]! : '';
  return iStr + fStr;
}

export const fcitx5LibimeDictFormat: FormatPlugin = {
  meta: {
    id: 'fcitx5_libime_dict',
    name: 'Fcitx5 / LibIME 二进制词典',
    ecosystem: 'fcitx',
    category: 'pinyin',
    extensions: ['.dict'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L3',
    description:
      'Fcitx5 / LibIME 二进制拼音词典 (.dict，Cedar DATrie + Zstd v1/v2 双向直出，免 libime_pinyindict 编译)',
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
      ioDefaults: { encoding: 'utf-8', lineEnding: '\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(head) {
    if (head.byteLength < 8) return 0;
    const dv = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const magic = dv.getUint32(0, false);
    const version = dv.getUint32(4, false);
    if (
      magic === LIBIME_MAGIC &&
      (version === LIBIME_VERSION_V1 || version === LIBIME_VERSION_V2)
    ) {
      return 0.99;
    }
    return 0;
  },
  async import(data) {
    if (data.byteLength < 8) {
      throw new Error('不是有效的 LibIME 二进制词典文件');
    }
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const magic = dv.getUint32(0, false);
    if (magic !== LIBIME_MAGIC) {
      throw new Error(`LibIME 魔数不匹配：0x${magic.toString(16)}`);
    }
    const version = dv.getUint32(4, false);
    const body = data.subarray(8);
    let rawTrie: Uint8Array;
    if (version === LIBIME_VERSION_V1) {
      rawTrie = body;
    } else if (version === LIBIME_VERSION_V2) {
      rawTrie = zstdDecompress(body);
    } else {
      throw new Error(`不支持的 LibIME 二进制版本：${version}`);
    }

    const trie = CedarFloatTrie.load(rawTrie);
    const entries: DictEntry[] = [];

    for (const { key, value } of trie.enumerate()) {
      const sep = key.indexOf(HANZI_SEP);
      if (sep <= 0 || sep % 2 !== 0 || sep === key.length - 1) continue;
      const word = decodeUtf8Loose(key.subarray(sep + 1));
      if (!word) continue;

      const sylCount = sep >>> 1;
      const syllables: string[] = [];
      let valid = true;
      for (let i = 0; i < sylCount; i++) {
        const s = decodeLibimeSyllable(key[i * 2]!, key[i * 2 + 1]!);
        if (!s) {
          valid = false;
          break;
        }
        syllables.push(s);
      }
      if (!valid || syllables.length === 0) continue;

      entries.push(
        createEntry(word, {
          code: syllables.join("'"),
          pinyin: syllables,
          codeKind: 'syllable_pinyin',
          frequency: libimeWeightToRank(value),
          weightHint: value,
        }),
      );
    }
    return entries;
  },
  async export(entries) {
    const trie = new CedarFloatTrie();
    let count = 0;

    for (const e of entries) {
      if (!e.word || e.section === 'blacklist' || e.section === 'deleted') continue;
      const syls = extractEntrySyllables(e);
      if (syls.length === 0) continue;

      const encodedPairs: number[] = [];
      let ok = true;
      for (const s of syls) {
        const pair = encodeLibimeSyllable(s);
        if (!pair) {
          ok = false;
          break;
        }
        encodedPairs.push(pair[0], pair[1]);
      }
      if (!ok) continue;

      const wordBytes = encodeUtf8(e.word);
      const key = new Uint8Array(encodedPairs.length + 1 + wordBytes.length);
      key.set(encodedPairs, 0);
      key[encodedPairs.length] = HANZI_SEP;
      key.set(wordBytes, encodedPairs.length + 1);

      const weight =
        e.weightHint !== undefined && Number.isFinite(e.weightHint) && Math.abs(e.weightHint) <= 10
          ? e.weightHint
          : rankToLibimeWeight(e.frequency ?? 10);
      trie.set(key, weight);
      count++;
    }

    if (count === 0) {
      throw new Error('没有可导出的 LibIME 词条：请确保词条包含有效拼音编码');
    }

    const rawTrie = trie.save();
    const compressed = wrapZstdRawFrame(rawTrie);
    const out = new Uint8Array(8 + compressed.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, LIBIME_MAGIC, false);
    dv.setUint32(4, LIBIME_VERSION_V2, false);
    out.set(compressed, 8);
    return out;
  },
};
