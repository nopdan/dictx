import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader, BinaryWriter, encodeUtf16Le, startsWithAscii } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const MAGIC = 'mschxudp';
const MS_EPOCH_DIFF = 946684800; // 2000-01-01 - 1970-01-01

export const msUdpFormat: FormatPlugin = {
  meta: {
    id: 'ms_udp',
    name: '微软自定义短语',
    ecosystem: 'microsoft',
    category: 'phrase',
    extensions: ['.dat'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L2',
    description: 'Windows 微软输入法用户自定义短语 (.dat，支持 1~9 候选位与时间戳)',
    spec: {
      paradigm: 'phrase_trigger',
      codeSpec: {
        kind: 'shortcut',
        required: true,
        separator: '',
        umlaut: 'v',
        allowedCodePattern: '^[a-zA-Z0-9]{1,32}$',
      },
      orderSpec: {
        mechanism: 'rank_asc',
        supportsFrequency: false,
        supportsRank: true,
        maxRank: 9,
        requiresCodeSort: false,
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
      throw new Error('无效的微软自定义短语文件头（期望 mschxudp）');
    }

    r.seek(0x10);
    const offsetStart = r.readUint32();
    const entryStart = r.readUint32();
    r.readUint32(); // entryEnd
    const count = r.readUint32();

    const entries: DictEntry[] = [];
    for (let i = 0; i < count; i++) {
      r.seek(offsetStart + 4 * i);
      const relOffset = r.readUint32();
      r.seek(entryStart + relOffset);
      r.skip(6);
      const rank = r.readUint8();
      r.skip(1 + 4); // 0x06 + 4 zeros
      const msStamp = r.readUint32();
      const lastUsed = msStamp > 0 ? msStamp + MS_EPOCH_DIFF : undefined;

      const code = r.readNullTerminatedUtf16Le();
      const word = r.readNullTerminatedUtf16Le();

      if (word) {
        const isCompactPinyin = /^[a-z]+$/i.test(code) && /[\p{Script=Han}]/u.test(word);
        entries.push(
          createEntry(word, {
            code,
            rank: rank || 1,
            lastUsed,
            codeKind: isCompactPinyin ? 'compact_pinyin' : 'shortcut',
          }),
        );
      }
    }
    return entries;
  },
  async export(entries, options) {
    const autoRank = options?.autoRank !== false;

    // 先过滤并按同码 rank 升序 -> frequency 降序稳定排好序，再分配 1..9 不冲突坑位
    const indexed = entries
      .map((e, origIdx) => {
        if (!e.word || e.section === 'blacklist' || e.section === 'deleted') return null;
        const code = e.code.replaceAll(/['\s]+/g, '');
        if (!code) return null;
        return { entry: e, code, origIdx };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const byCode = new Map<string, typeof indexed>();
    const codeOrder: string[] = [];
    for (const item of indexed) {
      let bucket = byCode.get(item.code);
      if (!bucket) {
        bucket = [];
        byCode.set(item.code, bucket);
        codeOrder.push(item.code);
      }
      bucket.push(item);
    }

    const valid: Array<DictEntry & { code: string; rank: number }> = [];
    for (const code of codeOrder) {
      const bucket = byCode.get(code)!;
      if (bucket.length > 1) {
        bucket.sort((a, b) => {
          const ra = a.entry.rank ?? Number.POSITIVE_INFINITY;
          const rb = b.entry.rank ?? Number.POSITIVE_INFINITY;
          if (ra !== rb) return ra - rb;
          const fa = a.entry.frequency ?? -1;
          const fb = b.entry.frequency ?? -1;
          if (fa !== fb) return fb - fa;
          return a.origIdx - b.origIdx;
        });
      }
      const used = new Set<number>();
      for (const { entry } of bucket) {
        let rank = Math.max(1, Math.min(9, entry.rank ?? 1));
        if (autoRank) {
          if (entry.rank === undefined || used.has(rank)) {
            let next = 1;
            while (used.has(next) && next < 9) next++;
            rank = next;
          }
          used.add(rank);
        }
        valid.push({ ...entry, code, rank });
      }
    }

    const nowUnix = Math.floor(Date.now() / 1000);
    const defaultMsStamp = Math.max(0, nowUnix - MS_EPOCH_DIFF);

    const header = new BinaryWriter();
    header.writeAscii(MAGIC);
    header.writeBytes(new Uint8Array([0x02, 0x00, 0x60, 0x00, 0x01, 0x00, 0x00, 0x00]));
    header.writeUint32(0x40); // offset table start
    header.writeUint32(0x40 + valid.length * 4); // entry start
    header.writeUint32(0); // placeholder for total length
    header.writeUint32(valid.length);
    header.writeUint32(nowUnix);
    header.writeZeros(28);

    const offsets = new BinaryWriter();
    const body = new BinaryWriter();
    let relOffset = 0;

    for (const entry of valid) {
      offsets.writeUint32(relOffset);
      const codeBytes = encodeUtf16Le(entry.code);
      const wordBytes = encodeUtf16Le(entry.word);
      const entryStamp =
        entry.lastUsed && entry.lastUsed > MS_EPOCH_DIFF
          ? entry.lastUsed - MS_EPOCH_DIFF
          : defaultMsStamp;

      body.writeBytes(new Uint8Array([0x10, 0x00, 0x10, 0x00]));
      body.writeUint16(codeBytes.byteLength + 18);
      body.writeUint8(Math.max(1, Math.min(9, entry.rank)));
      body.writeBytes(new Uint8Array([0x06, 0x00, 0x00, 0x00, 0x00]));
      body.writeUint32(entryStamp);
      body.writeBytes(codeBytes);
      body.writeZeros(2);
      body.writeBytes(wordBytes);
      body.writeZeros(2);

      relOffset += wordBytes.byteLength + codeBytes.byteLength + 20;
    }

    const combined = new BinaryWriter();
    combined.writeBytes(header.toUint8Array());
    combined.writeBytes(offsets.toUint8Array());
    combined.writeBytes(body.toUint8Array());

    const out = combined.toUint8Array();
    new DataView(out.buffer).setUint32(0x18, out.byteLength, true);
    return out;
  },
};
