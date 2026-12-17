import { decompress as zstdDecompress } from 'fzstd';
import { createEntry, type DictEntry } from '../core/types.ts';
import { libimeWeightToRank, rankToLibimeWeight } from './libime.ts';
import type { FormatPlugin } from './types.ts';

const LIBIME_MAGIC = 0x000fc613;
const LIBIME_VERSION_V1 = 0x1;
const LIBIME_VERSION_V2 = 0x2;
const HANZI_SEP = 0x21; // '!'
const ZSTD_RAW_BLOCK_MAX = 131072; // RFC 8878 max block size = 128 KiB

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder('utf-8');
const FLOAT_SCRATCH = new DataView(new ArrayBuffer(4));

function floatToI32Bits(v: number): number {
  FLOAT_SCRATCH.setFloat32(0, v, true);
  return FLOAT_SCRATCH.getInt32(0, true);
}

function i32BitsToFloat(bits: number): number {
  FLOAT_SCRATCH.setInt32(0, bits, true);
  return FLOAT_SCRATCH.getFloat32(0, true);
}

// ===== LibIME Pinyin Initial / Final Table (pinyindata.cpp) =====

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
    const canonical = `${lower.slice(0, -2)}ve`;
    return SYLLABLE_MAP.get(canonical) ?? null;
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

// ===== Cedar Double-Array Trie (DATrie<float>) =====

const VALUE_SIZE = 4;
const MAX_ALLOC_SIZE = 1 << 16;
const ORDERED = true;
const MAX_TRIAL = 1;
const NO_VALUE = 0x7fc00001 | 0;
const NO_PATH = 0x7fc00002 | 0;

interface CedarBlock {
  prev: number;
  next: number;
  num: number;
  reject: number;
  trial: number;
  ehead: number;
}

export class CedarFloatTrie {
  private base = new Int32Array(256);
  private check = new Int32Array(256);
  private arrayLen = 0;

  private tail = new Uint8Array(4);
  private tailLen = 0;
  private tail0: number[] = [];

  private sibling = new Uint8Array(256);
  private child = new Uint8Array(256);
  private ninfoLen = 0;

  private blocks: CedarBlock[] = [];
  private blockLen = 0;

  private bheadF = 0;
  private bheadC = 0;
  private bheadO = 0;
  private reject = new Int32Array(257);

  constructor() {
    this.init();
  }

  private get size(): number {
    return this.ninfoLen;
  }

  private get capacity(): number {
    return this.arrayLen;
  }

  private init(): void {
    this.bheadF = 0;
    this.bheadC = 0;
    this.bheadO = 0;
    this.tail0 = [];

    this.arrayResize(256);
    this.base[0] = 0;
    this.check[0] = -1;
    for (let i = 1; i < 256; i++) {
      this.base[i] = i === 1 ? -255 : -(i - 1);
      this.check[i] = i === 255 ? -1 : -(i + 1);
    }

    this.ninfoResize(256);
    this.blockResize(1);
    this.blocks[0]!.ehead = 1;

    this.tailResize(0);
    this.tailResize(VALUE_SIZE);

    for (let i = 0; i <= 256; i++) {
      this.reject[i] = i + 1;
    }
  }

  set(key: Uint8Array, value: number): void {
    const ref = { from: 0 };
    let offset = 0;
    let pos = 0;
    const len = key.length;

    while (this.base[ref.from]! >= 0) {
      if (pos === len) {
        const to = this.follow(ref, 0);
        this.base[to] = floatToI32Bits(value);
        return;
      }
      ref.from = this.follow(ref, key[pos]!);
      pos++;
    }
    offset = -this.base[ref.from]!;

    if (offset >= VALUE_SIZE) {
      const posOrig = pos;
      const tailBase = offset - posOrig;
      while (pos < len && key[pos] === this.tail[tailBase + pos]) {
        pos++;
      }

      if (pos === len && this.tail[tailBase + pos] === 0) {
        this.storeTailValue(tailBase + len + 1, value);
        return;
      }

      for (let pos2 = posOrig; pos2 < pos; pos2++) {
        ref.from = this.follow(ref, key[pos2]!);
      }

      let moved = pos - posOrig;
      if (this.tail[tailBase + pos] !== 0) {
        const toOld = this.follow(ref, this.tail[tailBase + pos]!);
        moved++;
        this.base[toOld] = -(offset + moved);
        moved -= 1 + VALUE_SIZE;
      }

      moved += offset;
      for (let i = offset; i <= moved; i += 1 + VALUE_SIZE) {
        this.tail0.push(i);
      }

      if (pos === len || this.tail[tailBase + pos] === 0) {
        const to = this.follow(ref, 0);
        if (pos === len) {
          this.base[to] = floatToI32Bits(value);
          return;
        }
        this.base[to] = this.loadTailValue(tailBase + pos + 1);
      }

      ref.from = this.follow(ref, key[pos]!);
      pos++;
    }

    const needed = len - pos + 1 + VALUE_SIZE;
    if (pos === len && this.tail0.length > 0) {
      const offset0 = this.tail0.pop()!;
      this.tail[offset0] = 0;
      this.base[ref.from] = -offset0;
      this.storeTailValue(offset0 + 1, value);
      return;
    }

    this.base[ref.from] = -this.tailLen;
    const oldLength = this.tailLen;
    const writePos = pos;
    this.tailResize(this.tailLen + needed);
    if (pos < len) {
      do {
        this.tail[oldLength + pos - writePos] = key[pos]!;
      } while (++pos < len);
    }
    this.storeTailValue(oldLength - writePos + len + 1, value);
  }

  private follow(ref: { from: number }, label: number): number {
    const nodeBase = this.base[ref.from]!;
    if (nodeBase < 0 || this.check[nodeBase ^ label]! < 0) {
      const to = this.popEnode(nodeBase, label, ref.from);
      this.pushSibling(ref.from, to ^ label, label, nodeBase >= 0);
      return to;
    }
    if (this.check[nodeBase ^ label] !== ref.from) {
      return this.resolve(ref, nodeBase, label);
    }
    return nodeBase ^ label;
  }

  private findPlace(): number {
    if (this.bheadC !== 0) return this.blocks[this.bheadC]!.ehead;
    if (this.bheadO !== 0) return this.blocks[this.bheadO]!.ehead;
    return this.addBlock() << 8;
  }

  private findPlaceMulti(children: Uint8Array, first: number, last: number): number {
    if (this.bheadO !== 0) {
      let bi = this.bheadO;
      const bz = this.blocks[this.bheadO]!.prev;
      const nc = last - first;
      while (true) {
        const blk = this.blocks[bi]!;
        if (blk.num >= nc && nc < blk.reject) {
          let e = blk.ehead;
          while (true) {
            const baseIndex = e ^ children[first]!;
            let p = first;
            while (true) {
              p++;
              if (this.check[baseIndex ^ children[p]!]! >= 0) break;
              if (p + 1 === last) {
                blk.ehead = e;
                return blk.ehead;
              }
            }
            e = -this.check[e]!;
            if (e === blk.ehead) break;
          }
        }

        blk.reject = nc;
        if (blk.reject < this.reject[blk.num]!) {
          this.reject[blk.num] = blk.reject;
        }

        const biNext = blk.next;
        blk.trial++;
        if (blk.trial === MAX_TRIAL) {
          this.transferBlock(bi, 'O', 'C');
        }
        if (bi === bz) break;
        bi = biNext;
      }
    }
    return this.addBlock() << 8;
  }

  private getHead(kind: 'F' | 'C' | 'O'): number {
    return kind === 'F' ? this.bheadF : kind === 'C' ? this.bheadC : this.bheadO;
  }

  private setHead(kind: 'F' | 'C' | 'O', value: number): void {
    if (kind === 'F') this.bheadF = value;
    else if (kind === 'C') this.bheadC = value;
    else this.bheadO = value;
  }

  private popBlock(bi: number, headKind: 'F' | 'C' | 'O', isLast: boolean): void {
    if (isLast) {
      this.setHead(headKind, 0);
    } else {
      const prev = this.blocks[bi]!.prev;
      const next = this.blocks[bi]!.next;
      this.blocks[prev]!.next = next;
      this.blocks[next]!.prev = prev;
      if (bi === this.getHead(headKind)) {
        this.setHead(headKind, next);
      }
    }
  }

  private pushBlock(bi: number, headKind: 'F' | 'C' | 'O', isEmpty: boolean): void {
    if (isEmpty) {
      this.blocks[bi]!.prev = bi;
      this.blocks[bi]!.next = bi;
      this.setHead(headKind, bi);
    } else {
      const headOut = this.getHead(headKind);
      const tailOut = this.blocks[headOut]!.prev;
      this.blocks[bi]!.prev = tailOut;
      this.blocks[bi]!.next = headOut;
      this.blocks[tailOut]!.next = bi;
      this.blocks[headOut]!.prev = bi;
      this.setHead(headKind, bi);
    }
  }

  private addBlock(): number {
    if (this.size === this.capacity) {
      const newCap = this.capacity + Math.min(this.size, MAX_ALLOC_SIZE);
      this.arrayResize(newCap);
      this.blockResize(this.size >> 8);
    }

    this.blockResize(this.blockLen + 1);
    const bi = this.size >> 8;
    this.blocks[bi]!.ehead = this.size;

    this.base[this.size] = -(this.size + 255);
    this.check[this.size] = -(this.size + 1);
    for (let i = this.size + 1; i < this.size + 255; i++) {
      this.base[i] = -(i - 1);
      this.check[i] = -(i + 1);
    }
    this.base[this.size + 255] = -(this.size + 254);
    this.check[this.size + 255] = -this.size;

    this.pushBlock(bi, 'O', this.bheadO === 0);
    this.ninfoResize(this.size + 256);
    return (this.size >> 8) - 1;
  }

  private transferBlock(bi: number, fromKind: 'F' | 'C' | 'O', toKind: 'F' | 'C' | 'O'): void {
    this.popBlock(bi, fromKind, bi === this.blocks[bi]!.next);
    this.pushBlock(bi, toKind, this.getHead(toKind) === 0 && this.blocks[bi]!.num !== 0);
  }

  private popEnode(nodeBase: number, label: number, from: number): number {
    const e = nodeBase < 0 ? this.findPlace() : nodeBase ^ label;
    const bi = e >> 8;
    const blk = this.blocks[bi]!;

    blk.num--;
    if (blk.num === 0) {
      if (bi !== 0) this.transferBlock(bi, 'C', 'F');
    } else {
      this.check[-this.base[e]!] = this.check[e]!;
      this.base[-this.check[e]!] = this.base[e]!;
      if (e === blk.ehead) blk.ehead = -this.check[e]!;
      if (bi !== 0 && blk.num === 1 && blk.trial !== MAX_TRIAL) {
        this.transferBlock(bi, 'O', 'C');
      }
    }

    this.base[e] = label !== 0 ? -1 : 0;
    this.check[e] = from;
    if (nodeBase < 0) this.base[from] = e ^ label;
    return e;
  }

  private pushEnode(e: number): void {
    const bi = e >> 8;
    const blk = this.blocks[bi]!;
    blk.num++;
    if (blk.num === 1) {
      blk.ehead = e;
      this.base[e] = -e;
      this.check[e] = -e;
      if (bi !== 0) this.transferBlock(bi, 'F', 'C');
    } else {
      const prev = blk.ehead;
      const next = -this.check[prev]!;
      this.base[e] = -prev;
      this.check[e] = -next;
      this.check[prev] = -e;
      this.base[next] = -e;
      if (blk.num === 2 || blk.trial === MAX_TRIAL) {
        if (bi !== 0) this.transferBlock(bi, 'C', 'O');
      }
      blk.trial = 0;
    }
    if (blk.reject < this.reject[blk.num]!) {
      blk.reject = this.reject[blk.num]!;
    }
    this.sibling[e] = 0;
    this.child[e] = 0;
  }

  private pushSibling(from: number, nodeBase: number, label: number, flag = true): void {
    let useChild = true;
    let index = from;
    let c = this.child[from]!;
    if (flag && (ORDERED ? label > c : c === 0)) {
      do {
        useChild = false;
        index = nodeBase ^ c;
        c = this.sibling[index]!;
      } while (ORDERED && c !== 0 && c < label);
    }
    this.sibling[nodeBase ^ label] = c;
    if (useChild) this.child[index] = label;
    else this.sibling[index] = label;
  }

  private consult(baseN: number, baseP: number, cN: number, cP: number): boolean {
    let a = cN;
    let b = cP;
    do {
      a = this.sibling[baseN ^ a]!;
      b = this.sibling[baseP ^ b]!;
    } while (a !== 0 && b !== 0);
    return b !== 0;
  }

  private setChild(
    out: Uint8Array,
    startIndex: number,
    nodeBase: number,
    cInit: number,
    label: number,
    hasLabel: boolean,
  ): number {
    let index = startIndex;
    let c = cInit;
    if (c === 0) {
      out[index++] = c;
      c = this.sibling[nodeBase ^ c]!;
    }
    if (ORDERED && hasLabel) {
      while (c !== 0 && c < label) {
        out[index++] = c;
        c = this.sibling[nodeBase ^ c]!;
      }
    }
    if (hasLabel) {
      out[index++] = label;
    }
    while (c !== 0) {
      out[index++] = c;
      c = this.sibling[nodeBase ^ c]!;
    }
    return index;
  }

  private resolve(ref: { from: number }, baseN: number, labelN: number): number {
    const toPn = baseN ^ labelN;
    const fromP = this.check[toPn]!;
    const baseP = this.base[fromP]!;
    const flag = this.consult(baseN, baseP, this.child[ref.from]!, this.child[fromP]!);

    const children = new Uint8Array(256);
    const first = 0;
    const last = flag
      ? this.setChild(children, first, baseN, this.child[ref.from]!, labelN, true)
      : this.setChild(children, first, baseP, this.child[fromP]!, 0, false);

    const place =
      first + 1 === last ? this.findPlace() : this.findPlaceMulti(children, first, last);
    const newBase = place ^ children[first]!;
    const from = flag ? ref.from : fromP;
    const oldBase = flag ? baseN : baseP;
    if (flag && children[first] === labelN) {
      this.child[from] = labelN;
    }

    this.base[from] = newBase;
    for (let pi = first; pi < last; pi++) {
      const ch = children[pi]!;
      const to = this.popEnode(newBase, ch, from);
      const toOld = oldBase ^ ch;
      this.sibling[to] = pi + 1 === last ? 0 : children[pi + 1]!;
      if (flag && toOld === toPn) continue;

      this.base[to] = this.base[toOld]!;
      if (this.base[to]! > 0 && ch !== 0) {
        let c = this.child[toOld]!;
        this.child[to] = c;
        while (true) {
          this.check[this.base[to]! ^ c] = to;
          c = this.sibling[this.base[to]! ^ c]!;
          if (c === 0) break;
        }
      }

      if (!flag && toOld === ref.from) {
        ref.from = to;
      }

      if (!flag && toOld === toPn) {
        this.pushSibling(ref.from, toPn ^ labelN, labelN);
        this.child[toOld] = 0;
        this.base[toOld] = labelN !== 0 ? -1 : 0;
        this.check[toOld] = ref.from;
      } else {
        this.pushEnode(toOld);
      }
    }

    return flag ? newBase ^ labelN : toPn;
  }

  private shrinkTail(): void {
    const out: number[] = [0, 0, 0, 0];
    for (let to = 0; to < this.size; to++) {
      const chk = this.check[to]!;
      if (chk < 0 || this.base[chk] === to || this.base[to]! >= 0) continue;
      const source = -this.base[to]!;
      this.base[to] = -out.length;
      let i = 0;
      do {
        out.push(this.tail[source + i]!);
      } while (this.tail[source + i++] !== 0);
      const raw = this.loadTailValue(source + i);
      out.push(raw & 0xff, (raw >>> 8) & 0xff, (raw >>> 16) & 0xff, (raw >>> 24) & 0xff);
    }
    this.tail = new Uint8Array(out);
    this.tailLen = this.tail.length;
    this.tail0 = [];
  }

  save(): Uint8Array {
    this.shrinkTail();
    const total = 4 + 4 + this.tailLen + this.size * 8 + 12 + this.size * 2 + this.blockLen * 20;
    const buf = new Uint8Array(total);
    const dv = new DataView(buf.buffer);
    let pos = 0;

    dv.setUint32(pos, this.tailLen, false);
    pos += 4;
    dv.setUint32(pos, this.size, false);
    pos += 4;
    buf.set(this.tail.subarray(0, this.tailLen), pos);
    pos += this.tailLen;

    for (let i = 0; i < this.size; i++) {
      dv.setInt32(pos, this.base[i]!, false);
      dv.setInt32(pos + 4, this.check[i]!, false);
      pos += 8;
    }

    dv.setInt32(pos, this.bheadF, false);
    dv.setInt32(pos + 4, this.bheadC, false);
    dv.setInt32(pos + 8, this.bheadO, false);
    pos += 12;

    for (let i = 0; i < this.size; i++) {
      buf[pos++] = this.sibling[i]!;
      buf[pos++] = this.child[i]!;
    }

    for (let i = 0; i < this.blockLen; i++) {
      const blk = this.blocks[i]!;
      dv.setInt32(pos, blk.prev, false);
      dv.setInt32(pos + 4, blk.next, false);
      dv.setInt16(pos + 8, blk.num, false);
      dv.setInt16(pos + 10, blk.reject, false);
      dv.setInt32(pos + 12, blk.trial, false);
      dv.setInt32(pos + 16, blk.ehead, false);
      pos += 20;
    }
    return buf;
  }

  static load(data: Uint8Array): CedarFloatTrie {
    const trie = new CedarFloatTrie();
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let pos = 0;
    if (data.byteLength < 20) throw new Error('LibIME DATrie 数据过短');

    const tailLen = dv.getUint32(pos, false);
    pos += 4;
    const count = dv.getUint32(pos, false);
    pos += 4;

    if (pos + tailLen + count * 10 + 12 > data.byteLength) {
      throw new Error('LibIME DATrie 字节流截断');
    }

    trie.tail = data.slice(pos, pos + tailLen);
    trie.tailLen = tailLen;
    pos += tailLen;

    trie.arrayResize(count);
    for (let i = 0; i < count; i++) {
      trie.base[i] = dv.getInt32(pos, false);
      trie.check[i] = dv.getInt32(pos + 4, false);
      pos += 8;
    }

    trie.bheadF = dv.getInt32(pos, false);
    trie.bheadC = dv.getInt32(pos + 4, false);
    trie.bheadO = dv.getInt32(pos + 8, false);
    pos += 12;

    trie.ninfoResize(count);
    for (let i = 0; i < count; i++) {
      trie.sibling[i] = data[pos++]!;
      trie.child[i] = data[pos++]!;
    }

    const blockCount = count >>> 8;
    trie.blockResize(blockCount);
    for (let i = 0; i < blockCount; i++) {
      if (pos + 20 > data.byteLength) break;
      const blk = trie.blocks[i]!;
      blk.prev = dv.getInt32(pos, false);
      blk.next = dv.getInt32(pos + 4, false);
      blk.num = dv.getInt16(pos + 8, false);
      blk.reject = dv.getInt16(pos + 10, false);
      blk.trial = dv.getInt32(pos + 12, false);
      blk.ehead = dv.getInt32(pos + 16, false);
      pos += 20;
    }

    trie.tail0 = [];
    return trie;
  }

  *enumerate(): Generator<{ key: Uint8Array; value: number }> {
    const state = { index: 0, offset: 0, len: 0 };
    let resultRaw = this.begin(state);
    while (resultRaw !== NO_PATH) {
      if (resultRaw !== NO_VALUE) {
        yield {
          key: this.suffix(state.len, state.index, state.offset),
          value: i32BitsToFloat(resultRaw),
        };
      }
      resultRaw = this.next(state);
    }
  }

  private begin(state: { index: number; offset: number; len: number }): number {
    let from = state.index;
    let nodeBase = state.offset !== 0 ? -state.offset : this.base[from]!;
    if (nodeBase >= 0) {
      let c = this.child[from]!;
      if (from === 0) {
        c = this.sibling[nodeBase ^ c]!;
        if (c === 0) return NO_PATH;
      }
      while (c !== 0 && nodeBase >= 0) {
        from = nodeBase ^ c;
        nodeBase = this.base[from]!;
        c = this.child[from]!;
        state.len++;
      }
      if (nodeBase >= 0) {
        state.index = from;
        return this.base[nodeBase ^ c]!;
      }
    }

    state.index = from;
    const tailStart = -nodeBase;
    const lenTail = this.strLen(tailStart);
    state.offset = tailStart + lenTail;
    state.len += lenTail;
    return this.loadTailValue(tailStart + lenTail + 1);
  }

  private next(state: { index: number; offset: number; len: number }): number {
    let c = 0;
    if (state.offset !== 0) {
      const offset = state.offset;
      state.offset = 0;
      state.len -= offset - -this.base[state.index]!;
    } else {
      c = this.sibling[this.base[state.index]!]!;
    }

    while (c === 0 && !(state.offset === 0 && state.index === 0)) {
      c = this.sibling[state.index]!;
      state.index = this.check[state.index]!;
      state.len--;
    }

    if (c === 0) return NO_PATH;
    state.index = this.base[state.index]! ^ c;
    state.len++;
    return this.begin(state);
  }

  private suffix(lenIn: number, toIn: number, offset: number): Uint8Array {
    const key = new Uint8Array(lenIn);
    let len = lenIn;
    let to = toIn;
    if (offset !== 0) {
      let lenTail = this.strLen(-this.base[to]!);
      if (len > lenTail) {
        len -= lenTail;
      } else {
        lenTail = len;
        len = 0;
      }
      key.set(this.tail.subarray(offset - lenTail, offset), len);
    }

    while (len-- > 0) {
      const from = this.check[to]!;
      key[len] = (this.base[from]! ^ to) & 0xff;
      to = from;
    }
    return key;
  }

  private strLen(offset: number): number {
    let i = 0;
    while (offset + i < this.tail.length && this.tail[offset + i] !== 0) i++;
    return i;
  }

  private storeTailValue(offset: number, value: number): void {
    const bits = floatToI32Bits(value);
    this.tail[offset] = bits & 0xff;
    this.tail[offset + 1] = (bits >>> 8) & 0xff;
    this.tail[offset + 2] = (bits >>> 16) & 0xff;
    this.tail[offset + 3] = (bits >>> 24) & 0xff;
  }

  private loadTailValue(offset: number): number {
    return (
      this.tail[offset]! |
      (this.tail[offset + 1]! << 8) |
      (this.tail[offset + 2]! << 16) |
      (this.tail[offset + 3]! << 24)
    );
  }

  private arrayResize(newLen: number): void {
    if (newLen > this.base.length) {
      let cap = this.base.length || 256;
      while (cap < newLen) cap *= 2;
      const nextBase = new Int32Array(cap);
      const nextCheck = new Int32Array(cap);
      nextBase.set(this.base);
      nextCheck.set(this.check);
      this.base = nextBase;
      this.check = nextCheck;
    }
    if (newLen > this.arrayLen) {
      this.base.fill(0, this.arrayLen, newLen);
      this.check.fill(0, this.arrayLen, newLen);
    }
    this.arrayLen = newLen;
  }

  private ninfoResize(newLen: number): void {
    if (newLen > this.sibling.length) {
      let cap = this.sibling.length || 256;
      while (cap < newLen) cap *= 2;
      const nextSib = new Uint8Array(cap);
      const nextCh = new Uint8Array(cap);
      nextSib.set(this.sibling);
      nextCh.set(this.child);
      this.sibling = nextSib;
      this.child = nextCh;
    }
    if (newLen > this.ninfoLen) {
      this.sibling.fill(0, this.ninfoLen, newLen);
      this.child.fill(0, this.ninfoLen, newLen);
    }
    this.ninfoLen = newLen;
  }

  private blockResize(newLen: number): void {
    while (this.blocks.length < newLen) {
      this.blocks.push({ prev: 0, next: 0, num: 256, reject: 257, trial: 0, ehead: 0 });
    }
    for (let i = this.blockLen; i < newLen; i++) {
      this.blocks[i] = { prev: 0, next: 0, num: 256, reject: 257, trial: 0, ehead: 0 };
    }
    this.blockLen = newLen;
  }

  private tailResize(newLen: number): void {
    if (newLen > this.tail.length) {
      let cap = this.tail.length || 16;
      while (cap < newLen) cap *= 2;
      const next = new Uint8Array(cap);
      next.set(this.tail);
      this.tail = next;
    }
    if (newLen > this.tailLen) {
      this.tail.fill(0, this.tailLen, newLen);
    }
    this.tailLen = newLen;
  }
}

// ===== RFC 8878 Zstd Raw-Block Frame Writer =====

/**
 * 封装标准 RFC 8878 Zstd 帧（Raw_Block, Block_Type=0）：
 * 兼容 libzstd / Fcitx5 libime（ZSTD_decompressStream）与 fzstd，零 WASM 依赖。
 */
function wrapZstdRawFrame(payload: Uint8Array): Uint8Array {
  const blockCount = Math.max(1, Math.ceil(payload.length / ZSTD_RAW_BLOCK_MAX));
  const out = new Uint8Array(9 + blockCount * 3 + payload.length);
  // Magic: 28 B5 2F FD
  out[0] = 0x28;
  out[1] = 0xb5;
  out[2] = 0x2f;
  out[3] = 0xfd;
  // Frame_Header_Descriptor = 0xA0 (FCS_Field_Size=2 -> 4B uint32 LE, Single_Segment_Flag=1)
  out[4] = 0xa0;
  out[5] = payload.length & 0xff;
  out[6] = (payload.length >>> 8) & 0xff;
  out[7] = (payload.length >>> 16) & 0xff;
  out[8] = (payload.length >>> 24) & 0xff;

  let outPos = 9;
  let inPos = 0;
  for (let b = 0; b < blockCount; b++) {
    const remaining = payload.length - inPos;
    const take = Math.min(remaining, ZSTD_RAW_BLOCK_MAX);
    const isLast = b === blockCount - 1 ? 1 : 0;
    const header = (take << 3) | isLast; // Block_Type = 0 (Raw)
    out[outPos++] = header & 0xff;
    out[outPos++] = (header >>> 8) & 0xff;
    out[outPos++] = (header >>> 16) & 0xff;
    if (take > 0) {
      out.set(payload.subarray(inPos, inPos + take), outPos);
      outPos += take;
      inPos += take;
    }
  }
  return out;
}

function extractEntrySyllables(e: DictEntry): string[] {
  if (e.pinyin && e.pinyin.length > 0) return e.pinyin;
  return e.code
    .trim()
    .split(/['\s]+/)
    .filter(Boolean);
}

export const libimeBinFormat: FormatPlugin = {
  meta: {
    id: 'libimebin',
    name: 'Fcitx5 / LibIME 二进制词典',
    category: 'pinyin',
    extensions: ['.dict'],
    isBinary: true,
    canImport: true,
    canExport: true,
    description:
      'Fcitx5 / LibIME 二进制拼音词典 (.dict，Cedar DATrie + Zstd v1/v2 双向直出，免 libime_pinyindict 编译)',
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
      const word = UTF8_DECODER.decode(key.subarray(sep + 1));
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

      const wordBytes = UTF8_ENCODER.encode(e.word);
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
