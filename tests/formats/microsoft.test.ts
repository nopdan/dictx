import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  detectBestFormat,
  msPinyinUdlFormat,
  msUdpFormat,
  msWubiLexFormat,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

describe('微软生态（ms_wubi_lex / ms_udp / ms_pinyin_udl）', () => {
  it('ms_wubi_lex 真实样本导入 + 26 字母字节偏移索引与倒序 priority 校验', async () => {
    const realEntries = await msWubiLexFormat.import!(fixture('ms_wubi_lex.lex'));
    expect(realEntries.length).toBeGreaterThan(100);

    const lexBytes = await msWubiLexFormat.export!(
      [
        createEntry('中国', { code: 'khlg', frequency: 50000 }),
        createEntry('工', { code: 'a', frequency: 100000 }),
        createEntry('测试', { code: 'ihiy', frequency: 100 }),
      ],
      { priorityMode: 'invertFreq' },
    );
    expect(detectBestFormat(lexBytes, 'ChsWubiNew.lex')?.formatId).toBe('ms_wubi_lex');

    // 验证 0x40..0xA7 26 字母字节偏移索引递增且非词条数
    const dv = new DataView(lexBytes.buffer, lexBytes.byteOffset, lexBytes.byteLength);
    expect(dv.getUint32(0x40, true)).toBe(0); // 'a' 块从 0 开始
    expect(dv.getUint32(0x40 + 8 * 4, true)).toBeGreaterThan(0); // 'i' 块在 'a' 之后
    expect(dv.getUint32(0x40 + 10 * 4, true)).toBeGreaterThan(dv.getUint32(0x40 + 8 * 4, true)); // 'k' > 'i'

    const back = await msWubiLexFormat.import!(lexBytes);
    expect(back.map((e) => `${e.word}:${e.code}`)).toEqual(['工:a', '测试:ihiy', '中国:khlg']);
    // 倒序优先级：高频词 weightHint 更小
    const byWord = new Map(back.map((e) => [e.word, e]));
    expect(byWord.get('工')!.weightHint!).toBeLessThan(byWord.get('测试')!.weightHint!);
  });

  it('ms_udp 真实 .dat / .lex 样本导入 + 同码顺延防覆盖', async () => {
    const datEntries = await msUdpFormat.import!(fixture('ms_udp.dat'));
    expect(datEntries.length).toBeGreaterThan(0);

    const lexEntries = await msUdpFormat.import!(fixture('ms_udp_lex.lex'));
    expect(lexEntries.length).toBeGreaterThan(50);

    const out = await msUdpFormat.export!(
      [
        createEntry('知识', { code: 'zs', rank: 1, frequency: 300 }),
        createEntry('指示', { code: 'zs', rank: 1, frequency: 200 }),
        createEntry('只是', { code: 'zs', rank: 1, frequency: 100 }),
      ],
      { autoRank: true },
    );
    const back = await msUdpFormat.import!(out);
    expect(back.map((e) => `${e.word}:${e.rank}`)).toEqual(['知识:1', '指示:2', '只是:3']);
  });

  it('ms_pinyin_udl 真实样本解析 + 双向导出（2~12 字过滤、lue/lve 兼容、1KB 对齐）', async () => {
    const realEntries = await msPinyinUdlFormat.import!(fixture('ms_pinyin_udl.dat'));
    expect(realEntries.length).toBeGreaterThan(10);

    const udlBytes = await msPinyinUdlFormat.export!([
      createEntry('人工智能', { code: "ren'gong'zhi'neng", frequency: 520 }),
      createEntry('策略', { code: "ce'lue", frequency: 88 }),
      createEntry('虐待', { code: "nve'dai", frequency: 42 }),
      createEntry('字', { code: 'zi', frequency: 9 }),
      createEntry('超过十二个字的词条应该被自动忽略掉', {
        code: "chao'guo'shi'er'ge'zi'de'ci'tiao'ying'gai'bei'zi'dong'hu'lve'diao",
      }),
    ]);
    expect(udlBytes.length % 1024).toBe(0);
    expect(detectBestFormat(udlBytes, 'ChsPinyinUDL.dat')?.formatId).toBe('ms_pinyin_udl');
    const back = await msPinyinUdlFormat.import!(udlBytes);
    expect(back.map((e) => `${e.word}:${e.code}`)).toEqual([
      "人工智能:ren'gong'zhi'neng",
      "策略:ce'lue",
      "虐待:nue'dai",
    ]);
  });
});
