import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  decodeTextAuto,
  detectBestFormat,
  fcitx4MbFormat,
  fcitx5LibimeDictFormat,
  fcitx5LibimeTxtFormat,
  libimeWeightToRank,
  rankToLibimeWeight,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

describe('Fcitx / LibIME 生态（fcitx5_libime_txt / fcitx5_libime_dict / fcitx4_mb）', () => {
  it('fcitx5_libime_txt 对数权重换算（#436）、双引号转义与无 BOM 输出', async () => {
    expect(rankToLibimeWeight(98000)).toBeCloseTo(3.991226, 5);
    expect(libimeWeightToRank(3.991226)).toBe(98000);
    expect(libimeWeightToRank(-0.5)).toBe(3);

    const bytes = await fcitx5LibimeTxtFormat.export!([
      createEntry('策略', { code: 'ce lue', frequency: 120 }),
      createEntry('虐待', { code: 'nue dai', frequency: 80 }),
      createEntry('hello world', { code: 'he lo', frequency: 10 }),
    ]);
    expect(bytes[0]).not.toBe(0xef); // 禁止 UTF-8 BOM
    expect(decodeTextAuto(bytes).trim().split('\n')).toEqual([
      "策略 ce'lve 1.079181",
      "虐待 nve'dai 0.90309",
      '"hello world" he\'lo 0',
    ]);
    expect(detectBestFormat(bytes, 'libime_dict.txt')?.formatId).toBe('fcitx5_libime_txt');
    const back = await fcitx5LibimeTxtFormat.import!(bytes);
    expect(back.map((e) => `${e.word}:${e.code}:${e.frequency}`)).toEqual([
      "策略:ce'lve:120",
      "虐待:nve'dai:80",
      "hello world:he'lo:10",
    ]);
  });

  it('fcitx5_libime_dict CedarFloatTrie + Zstd v2 双向往返与多键前缀分裂', async () => {
    const sample = [
      createEntry('中国', { code: "zhong'guo", frequency: 98000 }),
      createEntry('中华', { code: "zhong'hua", frequency: 54000 }),
      createEntry('中华人民共和国', { code: "zhong'hua'ren'min'gong'he'guo", frequency: 12000 }),
      createEntry('策略', { code: "ce'lue", frequency: 120 }),
      createEntry('虐待', { code: "nue'dai", frequency: 80 }),
      createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 3200 }),
      createEntry('人工', { code: "ren'gong", frequency: 500 }),
      createEntry('阿', { code: 'a', frequency: 10 }),
    ];

    const dictBytes = await fcitx5LibimeDictFormat.export!(sample);
    const dv = new DataView(dictBytes.buffer, dictBytes.byteOffset, dictBytes.byteLength);
    expect(dv.getUint32(0, false)).toBe(0x000fc613);
    expect(dv.getUint32(4, false)).toBe(2);
    expect([...dictBytes.subarray(8, 12)]).toEqual([0x28, 0xb5, 0x2f, 0xfd]);

    expect(detectBestFormat(dictBytes, 'sc.dict')?.formatId).toBe('fcitx5_libime_dict');
    const decoded = await fcitx5LibimeDictFormat.import!(dictBytes);
    const byWord = new Map(decoded.map((e) => [e.word, e]));
    expect(decoded.length).toBe(sample.length);
    expect(byWord.get('中国')?.frequency).toBe(98000);
    expect(byWord.get('策略')?.code).toBe("ce'lve");
    expect(byWord.get('虐待')?.code).toBe("nve'dai");
    expect(byWord.get('人工')?.frequency).toBe(500);
    expect(byWord.get('人工智能')?.frequency).toBe(3200);
  });

  it('fcitx4_mb 真实二进制码表样本导入', async () => {
    const entries = await fcitx4MbFormat.import!(fixture('fcitx4_mb.mb'));
    expect(entries.length).toBeGreaterThan(100);
    expect(entries[0]!.word.length).toBeGreaterThan(0);
    expect(entries[0]!.code.length).toBeGreaterThan(0);
  });
});
