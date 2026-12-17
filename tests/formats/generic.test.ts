import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  csvFormat,
  customTextFormat,
  decodeTextAuto,
  detectBestFormat,
  jsonFormat,
  wordsOnlyFormat,
} from '../../src/lib/formats/index.ts';

describe('通用数据交换（words / csv / json / custom_text）', () => {
  it('words / csv / json / custom_text 双向往返', async () => {
    const sample = [
      createEntry('中国', { code: "zhong'guo", pinyin: ['zhong', 'guo'], frequency: 100 }),
      createEntry('A, "B"', { code: 'ab', frequency: 20, rank: 2 }),
    ];

    const wordsBytes = await wordsOnlyFormat.export!(sample);
    expect((await wordsOnlyFormat.import!(wordsBytes)).map((e) => e.word)).toEqual([
      '中国',
      'A, "B"',
    ]);

    const csvBytes = await csvFormat.export!(sample);
    expect(detectBestFormat(csvBytes, 'dict.csv')?.formatId).toBe('csv');
    const csvBack = await csvFormat.import!(csvBytes);
    expect(csvBack.map((e) => `${e.word}|${e.code}|${e.frequency}|${e.rank ?? ''}`)).toEqual([
      "中国|zhong'guo|100|",
      'A, "B"|ab|20|2',
    ]);

    const jsonBytes = await jsonFormat.export!(sample);
    expect(detectBestFormat(jsonBytes, 'dict.json')?.formatId).toBe('json');
    expect((await jsonFormat.import!(jsonBytes)).length).toBe(2);

    const tplBytes = await customTextFormat.export!(sample, {
      mode: 'template',
      lineTemplate: '{code},{rank}={word}',
    });
    expect(decodeTextAuto(tplBytes).trim().split('\n')[1]).toBe('ab,2=A, "B"');
  });
});
