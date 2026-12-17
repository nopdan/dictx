import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader, BinaryWriter, encodeUtf16Le, startsWithAscii } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const MAGIC = 'imscwubi';
const ENTRY_START_OFFSET = 0xa8;
const INDEX_START_OFFSET = 0x40;

export type MswbPriorityMode = 'invertFreq' | 'byOrder' | 'preserveRaw';

/**
 * Windows 微软五笔系统词典 (.lex)
 * 规范要点：
 * 1. 0x40..0xA7 存放 26 个 uint32，表示各首字母 'a'..'z' 区块相对 0xA8 的字节偏移量（非词条个数）。
 * 2. 词条 weight (priority) 为 uint16 倒序优先级：数值越小越靠前（例如 的=3916, 中国=10938, 垫底=60000）。
 * 3. 编码严格为 1..4 位 ASCII 小写字母，记录须按编码升序排列并与首字母偏移索引严格对齐。
 */
export const msWubiLexFormat: FormatPlugin = {
  meta: {
    id: 'ms_wubi_lex',
    name: '微软五笔词典',
    ecosystem: 'microsoft',
    category: 'wubi',
    extensions: ['.lex'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L2',
    description: 'Windows 微软五笔系统词典二进制格式 (.lex，26 字母字节偏移索引 + 倒序优先级)',
    spec: {
      paradigm: 'table_code',
      codeSpec: {
        kind: 'shape_code',
        required: true,
        separator: '',
        umlaut: 'any',
        minLen: 1,
        maxLen: 4,
        allowedCodePattern: '^[a-z]{1,4}$',
      },
      orderSpec: {
        mechanism: 'priority_asc',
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
  sniff(head) {
    return startsWithAscii(head, MAGIC) ? 0.99 : 0;
  },
  async import(data) {
    const r = new BinaryReader(data);
    if (!startsWithAscii(data, MAGIC)) {
      throw new Error('无效的微软五笔词典文件头（期望 imscwubi）');
    }

    r.seek(0x0c);
    r.readUint32(); // idxStart (0x40)
    const entryStart = r.readUint32();
    const fileSize = r.readUint32();
    const limitEnd =
      fileSize > entryStart && fileSize <= data.byteLength ? fileSize : data.byteLength;
    r.seek(entryStart);

    const entries: DictEntry[] = [];
    while (r.remaining > 4 && data.byteLength - r.remaining + 4 < limitEnd) {
      const totalLen = r.readUint16();
      if (totalLen < 16 || totalLen - 2 > r.remaining) break;
      const priority = r.readUint16();
      const codeLen = Math.min(r.readUint16(), 4);
      const codeRaw = r.readBytes(8);
      const code = new TextDecoder('utf-16le').decode(codeRaw.subarray(0, codeLen * 2));
      const wordByteLen = Math.max(0, totalLen - 16);
      const word = r.readUtf16Le(wordByteLen);
      // 跳过结尾 2 字节 0x0000
      if (r.remaining >= 2) {
        r.skip(2);
      }

      if (word) {
        // 将微软五笔倒序 priority（越小越前）换算为正序 frequency，同时保留 weightHint 供无损回写
        const normalizedFreq =
          priority > 0 && priority < 65535 ? Math.max(1, 65535 - priority) : undefined;
        entries.push(
          createEntry(word, {
            code,
            frequency: normalizedFreq,
            weightHint: priority || undefined,
            codeKind: 'shape',
          }),
        );
      }
    }
    return entries;
  },
  async export(entries, options) {
    const priorityMode: MswbPriorityMode =
      options?.priorityMode === 'byOrder' || options?.priorityMode === 'preserveRaw'
        ? options.priorityMode
        : 'invertFreq';

    interface PreparedItem {
      word: string;
      code: string;
      frequency?: number;
      rank?: number;
      weightHint?: number;
      origIdx: number;
    }

    // 仅写入合法 1..4 位纯字母形码，并按编码升序排列（与 26 字母字节偏移索引对齐）
    const prepared: PreparedItem[] = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (!entry.word) continue;
      if (entry.section === 'blacklist' || entry.section === 'deleted') continue;
      const code = entry.code
        .toLowerCase()
        .replace(/[^a-z]/g, '')
        .slice(0, 4);
      if (!code) continue;
      prepared.push({
        word: entry.word,
        code,
        frequency: entry.frequency,
        rank: entry.rank,
        weightHint: entry.weightHint,
        origIdx: i,
      });
    }

    // 计算正序词频极值，用于 invertFreq 映射到 [4000, 60000] 安全优先级区间
    let minFreq = Number.POSITIVE_INFINITY;
    let maxFreq = 0;
    for (const item of prepared) {
      if (item.frequency !== undefined && item.frequency > 0) {
        if (item.frequency < minFreq) minFreq = item.frequency;
        if (item.frequency > maxFreq) maxFreq = item.frequency;
      }
    }
    const hasFreqRange = maxFreq > 0 && Number.isFinite(minFreq);
    const logMin = hasFreqRange ? Math.log1p(minFreq) : 0;
    const logMax = hasFreqRange ? Math.log1p(maxFreq) : 0;
    const logSpan = Math.max(0, logMax - logMin);

    const mapFreqToPriority = (freq?: number): number | undefined => {
      if (freq === undefined || freq <= 0 || !hasFreqRange) return undefined;
      if (logSpan <= 1e-9) return 10000;
      const ratio = (Math.log1p(freq) - logMin) / logSpan; // 0 (最低频) .. 1 (最高频)
      return Math.round(60000 - ratio * (60000 - 4000));
    };

    // 按 code 升序；同码内按 rank 升序 -> priority/frequency 优序 -> 原顺序稳定排列
    prepared.sort((a, b) => {
      if (a.code !== b.code) return a.code < b.code ? -1 : 1;
      const ra = a.rank ?? Number.POSITIVE_INFINITY;
      const rb = b.rank ?? Number.POSITIVE_INFINITY;
      if (ra !== rb) return ra - rb;
      if (
        priorityMode === 'preserveRaw' &&
        a.weightHint &&
        b.weightHint &&
        a.weightHint !== b.weightHint
      ) {
        return a.weightHint - b.weightHint;
      }
      const fa = a.frequency ?? -1;
      const fb = b.frequency ?? -1;
      if (fa !== fb) return fb - fa;
      return a.origIdx - b.origIdx;
    });

    const writer = new BinaryWriter();
    writer.writeAscii(MAGIC);
    writer.writeBytes(new Uint8Array([1, 0, 1, 0]));
    writer.writeUint32(INDEX_START_OFFSET); // index start = 0x40
    writer.writeUint32(ENTRY_START_OFFSET); // entry start = 0xA8
    writer.writeUint32(0); // placeholder for total size
    writer.writeUint32(Math.floor(Date.now() / 1000));
    writer.writeZeros(INDEX_START_OFFSET - 0x1c);
    writer.writeZeros(ENTRY_START_OFFSET - INDEX_START_OFFSET);

    // 26 字母首码区块相对 0xA8 的字节偏移表（严格对齐 wubi-lex lexFile.aardio 规范）
    const alphaOffsets = new Uint32Array(26);
    let prevAlpha = 96; // 'a' - 1
    let bodyOffset = 0;

    let lastCode = '';
    let sameCodePos = 0;
    let lastWrittenWeight = 0;

    for (const entry of prepared) {
      const firstCharCode = entry.code.charCodeAt(0);
      while (prevAlpha < firstCharCode && prevAlpha < 122) {
        prevAlpha++;
        alphaOffsets[prevAlpha - 97] = bodyOffset;
      }

      if (entry.code !== lastCode) {
        lastCode = entry.code;
        sameCodePos = 0;
        lastWrittenWeight = 0;
      }
      sameCodePos++;

      let weight: number;
      if (priorityMode === 'byOrder') {
        weight = Math.min(65535, sameCodePos);
      } else if (priorityMode === 'preserveRaw' && entry.weightHint && entry.weightHint > 0) {
        weight = Math.min(65535, Math.round(entry.weightHint));
      } else {
        const mapped = mapFreqToPriority(entry.frequency);
        if (mapped !== undefined) {
          // 同码内若映射值相等，略微递增以保持稳定顺位
          weight =
            sameCodePos > 1 && mapped <= lastWrittenWeight
              ? Math.min(65535, lastWrittenWeight + 1)
              : mapped;
        } else {
          weight = Math.min(65535, Math.max(lastWrittenWeight + 1, 50000 + sameCodePos));
        }
      }
      lastWrittenWeight = weight;

      const wordBytes = encodeUtf16Le(entry.word);
      const totalLen = 16 + wordBytes.byteLength;

      writer.writeUint16(totalLen);
      writer.writeUint16(weight);
      writer.writeUint16(entry.code.length);

      const codeSlot = new Uint8Array(8);
      codeSlot.set(encodeUtf16Le(entry.code).subarray(0, 8), 0);
      writer.writeBytes(codeSlot);
      writer.writeBytes(wordBytes);
      writer.writeZeros(2);

      // 每条记录占用的字节数 = totalLen（2+2+2+8+wordBytes+2 = 16 + wordBytes）
      bodyOffset += totalLen;
    }

    // 末尾尚未出现过的字母偏移全部指向数据区末尾
    while (prevAlpha < 122) {
      prevAlpha++;
      alphaOffsets[prevAlpha - 97] = bodyOffset;
    }

    const out = writer.toUint8Array();
    const view = new DataView(out.buffer);
    view.setUint32(0x14, out.byteLength, true);
    for (let i = 0; i < 26; i++) {
      view.setUint32(INDEX_START_OFFSET + i * 4, alphaOffsets[i] ?? 0, true);
    }
    return out;
  },
};
