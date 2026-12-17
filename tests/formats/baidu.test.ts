import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  baiduBakFormat,
  baiduBcdFormat,
  baiduBdictFormat,
  baiduDefFormat,
  baiduTableFormat,
  baiduTxtFormat,
  detectBestFormat,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

describe('百度生态（baidu_bdict / baidu_bcd / baidu_bak / baidu_def / baidu_txt / baidu_table）', () => {
  it('baidu_bdict / baidu_bcd / baidu_bak 真实样本导入', async () => {
    const bdictEntries = await baiduBdictFormat.import!(fixture('baidu_bdict.bdict'));
    expect(bdictEntries.length).toBeGreaterThan(20);

    const bcdEntries = await baiduBcdFormat.import!(fixture('baidu_bcd.bcd'));
    expect(bcdEntries.length).toBeGreaterThan(20);

    const bakEntries = await baiduBakFormat.import!(fixture('baidu_bak.bin'));
    expect(bakEntries.length).toBeGreaterThan(10);
  });

  it('baidu_bcd 双向二进制导出（含 lve→lue、ASCII 0xFF 混排与元数据）', async () => {
    const bcdBytes = await baiduBcdFormat.exportDocument!({
      entries: [
        createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 520 }),
        createEntry('策略', { code: "ce'lve", frequency: 88 }),
        createEntry('C语言', { code: "c'yu'yan", frequency: 120 }),
      ],
      docMeta: { sourceFormatId: 'baidu_bcd', title: '测试词库', author: 'dictx' },
      sectionStats: { main: 3 },
      notices: [],
    });
    expect(detectBestFormat(bcdBytes, 'test.bcd')?.formatId).toBe('baidu_bcd');
    const back = await baiduBcdFormat.import!(bcdBytes);
    expect(back.map((e) => `${e.word}:${e.code}`)).toEqual([
      "人工智能:ren'gong'zhi'neng",
      "策略:ce'lue",
      "C语言:C'yu'yan",
    ]);
  });

  it('baidu_def 真实样本解析与双向往返', async () => {
    const realEntries = await baiduDefFormat.import!(fixture('baidu_def.def'));
    expect(realEntries.length).toBeGreaterThan(10);

    const out = await baiduDefFormat.export!([
      createEntry('中国', { code: 'khlg' }),
      createEntry('工', { code: 'a' }),
    ]);
    const back = await baiduDefFormat.import!(out);
    expect(back.map((e) => `${e.word}:${e.code}`)).toEqual(['工:a', '中国:khlg']);
  });

  it('baidu_txt 真实样本与 baidu_table 双向往返', async () => {
    const txtEntries = await baiduTxtFormat.import!(fixture('baidu_txt.txt'));
    expect(txtEntries.length).toBeGreaterThan(50);

    const tableBytes = await baiduTableFormat.export!([
      createEntry('中国', { code: 'khlg' }),
      createEntry('工', { code: 'a' }),
    ]);
    expect(detectBestFormat(tableBytes, 'baidu_shouji.txt')?.formatId).toBe('baidu_table');
    const tableBack = await baiduTableFormat.import!(tableBytes);
    expect(tableBack.map((e) => `${e.code}:${e.word}`)).toEqual(['a:工', 'khlg:中国']);
  });
});
