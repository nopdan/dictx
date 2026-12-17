import { createEntry, type DictEntry } from '../../core/types.ts';
import { BinaryReader, BinaryWriter, encodeUtf16Le } from '../core/binary.ts';
import type { FormatPlugin } from '../core/types.ts';

const asciiDecoder = new TextDecoder('ascii');

export const baiduDefFormat: FormatPlugin = {
  meta: {
    id: 'baidu_def',
    name: '百度手机自定义方案',
    ecosystem: 'baidu',
    category: 'wubi',
    extensions: ['.def'],
    isBinary: true,
    canImport: true,
    canExport: true,
    verificationTier: 'L2',
    description: '百度手机输入法五笔自定义方案二进制格式 (.def，支持 =重码顺位与首字母索引)',
    spec: {
      paradigm: 'table_code',
      codeSpec: {
        kind: 'shape_code',
        required: true,
        separator: '',
        umlaut: 'any',
        maxCodeBytes: 255,
        allowedCodePattern: '^[`a-z][\\x21-\\x7e]{0,254}$',
      },
      orderSpec: {
        mechanism: 'file_order',
        supportsFrequency: false,
        supportsRank: true,
        requiresCodeSort: true,
      },
      wordSpec: { maxWordUtf16Bytes: 253 },
      ioDefaults: { encoding: 'utf-16le', lineEnding: '\r\n' },
      sections: { importable: ['main'], exportable: ['main'] },
      capabilities: {
        supportsDocMeta: false,
        supportsLocale: false,
        supportsDeleteRecovery: false,
      },
    },
  },
  sniff(_head, filename) {
    return filename.toLowerCase().endsWith('.def') ? 0.95 : 0;
  },
  async import(data) {
    if (data.length < 0x6d) return [];
    const r = new BinaryReader(data);
    r.seek(0x6d);
    const entries: DictEntry[] = [];

    while (r.remaining > 4) {
      const codeLen = r.readUint8();
      const wordSize = r.readUint8();
      if (codeLen === 0 || wordSize < 2 || codeLen + wordSize + 4 > r.remaining) break;

      const rawCode = asciiDecoder.decode(r.readBytes(codeLen));
      const [baseCode, rankPart] = rawCode.split('=');
      const code = baseCode ?? rawCode;
      const parsedRank = rankPart ? Number.parseInt(rankPart, 10) : undefined;
      const word = r.readUtf16Le(wordSize - 2);
      r.skip(6);

      if (word) {
        entries.push(
          createEntry(word, {
            code,
            rank:
              parsedRank && Number.isFinite(parsedRank) && parsedRank > 0 ? parsedRank : undefined,
            codeKind: 'shape',
          }),
        );
      }
    }
    return entries;
  },
  async export(entries) {
    const valid = entries
      .map((e, origIdx) => {
        if (!e.word || e.section === 'blacklist' || e.section === 'deleted') return null;
        const code = e.code.trim().toLowerCase().replaceAll(/\s+/g, '');
        if (!code || code.length > 255) return null;
        const firstByte = code.charCodeAt(0);
        if (firstByte < 0x60 || firstByte > 0x7a) return null;
        const wordBytes = encodeUtf16Le(e.word);
        if (wordBytes.byteLength + 2 > 255) return null;
        return { word: e.word, code, wordBytes, rank: e.rank, frequency: e.frequency, origIdx };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => {
        if (a.code !== b.code) return a.code < b.code ? -1 : 1;
        const ra = a.rank ?? Number.POSITIVE_INFINITY;
        const rb = b.rank ?? Number.POSITIVE_INFINITY;
        if (ra !== rb) return ra - rb;
        const fa = a.frequency ?? -1;
        const fb = b.frequency ?? -1;
        if (fa !== fb) return fb - fa;
        return a.origIdx - b.origIdx;
      });

    const lengthMap = new Map<number, number>();
    const body = new BinaryWriter();
    let maxCodeLen = 0;

    for (const e of valid) {
      if (e.code.length > maxCodeLen) maxCodeLen = e.code.length;
      body.writeUint8(e.code.length);
      body.writeUint8(e.wordBytes.byteLength + 2);
      body.writeAscii(e.code);
      body.writeBytes(e.wordBytes);
      body.writeZeros(6);

      const firstByte = e.code.charCodeAt(0) & 0xff;
      lengthMap.set(
        firstByte,
        (lengthMap.get(firstByte) ?? 0) + e.code.length + e.wordBytes.byteLength + 8,
      );
    }

    const header = new BinaryWriter();
    header.writeUint8(Math.min(255, maxCodeLen));
    let acc = 0;
    for (let i = 0; i <= 26; i++) {
      acc += lengthMap.get(i + 0x60) ?? 0;
      header.writeUint32(acc);
    }

    const out = new BinaryWriter();
    out.writeBytes(header.toUint8Array());
    out.writeBytes(body.toUint8Array());
    return out.toUint8Array();
  },
};
