import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  decodeTextAuto,
  detectBestFormat,
  gboardBinFormat,
  gboardZipFormat,
  googlePinyinTxtFormat,
  wetypeLeveldbFormat,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

describe('Google 生态（gboard_zip / gboard_bin / google_pinyin_txt）', () => {
  it('gboard_zip 真实样本导入、逐条 locale 透传及与 wetype ZIP 互斥', async () => {
    const realEntries = await gboardZipFormat.import!(fixture('gboard_zip.zip'));
    expect(realEntries.length).toBeGreaterThan(100);

    const out = await gboardZipFormat.export!([
      createEntry('中国', { code: 'zhongguo', locale: 'zh-CN' }),
      createEntry('臺灣', { code: 'taiwan', locale: 'zh-TW' }),
    ]);
    expect(detectBestFormat(out, 'dictionary.zip')?.formatId).toBe('gboard_zip');
    expect(wetypeLeveldbFormat.sniff!(out.subarray(0, 8192), 'dictionary.zip')).toBe(0);

    const back = await gboardZipFormat.import!(out);
    expect(back.map((e) => `${e.word}:${e.code}:${e.locale}`)).toEqual([
      '中国:zhongguo:zh-CN',
      '臺灣:taiwan:zh-TW',
    ]);
  });

  it('gboard_bin DA-TRIE + FPT2 解析（变体排在 KEY 前面 + ve→ue 还原）', async () => {
    const enc = new TextEncoder();
    const wordBytes = [...enc.encode('策略'), 0x00];
    const keyBytes = [0xee, 0x83, 0x9c, 0xee, 0x8b, 0xa3, 0x00];
    const varBytes = [0xee, 0x83, 0x80, 0xee, 0x8b, 0x80, 0x00];

    const bases: number[] = [];
    const checks: number[] = [];
    const nodeCount = 512;
    for (let i = 0; i < nodeCount; i++) {
      bases.push(0);
      checks.push(-1);
    }
    checks[1] = 0;
    let cursor = 260;
    const allocChain = (bytes: number[]): number => {
      let cur = 1;
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i]!;
        if (i === 0) {
          bases[1] = 0;
          checks[b] = 1;
          cur = b;
        } else {
          const next = cursor++;
          bases[cur] = next - b;
          checks[next] = cur;
          cur = next;
        }
      }
      return cur;
    };
    const valNode = allocChain(wordBytes);
    const keyNode = allocChain(keyBytes);
    const varNode = allocChain([0x61, ...varBytes]);

    const parts: number[] = [];
    const pushBytes = (arr: Uint8Array | number[]) => {
      for (const b of arr) parts.push(b);
    };
    const pushU32 = (v: number) => {
      parts.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
    };

    pushBytes([0x96, 0xa4, 0xcb, 0xa7]);
    pushU32(0);
    pushU32(3);
    pushU32(1);

    pushBytes(enc.encode('DA-TRIE\0'));
    pushU32(0);
    pushU32(0);
    const struct = new Uint8Array(536);
    new DataView(struct.buffer).setUint32(12, nodeCount, true);
    pushBytes(struct);
    for (let i = 0; i < nodeCount; i++) {
      pushU32(bases[i]! >>> 0);
      pushU32(checks[i]! >>> 0);
    }

    pushBytes(enc.encode('FixedPhraseTable'));
    pushU32(0);
    pushU32(0);
    pushU32(0);

    pushBytes(enc.encode('P-TABLE\0'));
    pushU32(0);
    pushU32(0);
    pushU32(0);
    pushU32(0);

    pushBytes(enc.encode('FixedPhraseTable'));
    pushU32(0);
    pushU32(2);
    pushU32(0);
    pushU32(varNode);
    pushU32(valNode);
    pushU32((0xa0 << 24) | 0);
    parts.push(0, 0);
    pushU32(keyNode);
    pushU32(valNode);
    pushU32((0xc0 << 24) | 42);
    parts.push(0, 0);

    const bin = new Uint8Array(parts);
    expect(detectBestFormat(bin, 'user_dict_3_3')?.formatId).toBe('gboard_bin');
    const rows = await gboardBinFormat.import!(bin);
    expect(rows.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(["策略:ce'lue:42"]);
  });

  it('google_pinyin_txt 双向往返（词<TAB>频<TAB>空格拼音）', async () => {
    const out = await googlePinyinTxtFormat.export!([
      createEntry('中国', { code: "zhong'guo", frequency: 999 }),
    ]);
    expect(decodeTextAuto(out).trim()).toBe('中国\t999\tzhong guo');
    expect(detectBestFormat(out, 'google_dict.txt')?.formatId).toBe('google_pinyin_txt');
    const back = await googlePinyinTxtFormat.import!(out);
    expect(back.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual(['中国:zhong guo:999']);
  });
});
