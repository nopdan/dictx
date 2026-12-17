import { describe, expect, it } from 'vitest';
import { createEntry } from '../../src/lib/core/index.ts';
import {
  computeSogouMd5,
  decodeTextAuto,
  detectBestFormat,
  exportFormatDocument,
  importFormatDocument,
  sogouBakFormat,
  sogouPhraseFormat,
  sogouScelFormat,
  sogouTxtFormat,
} from '../../src/lib/formats/index.ts';
import { fixture } from './_helpers.ts';

describe('搜狗生态（sogou_scel / sogou_bak / sogou_txt / sogou_phrase）', () => {
  it('sogou_scel 真实样本解析 + 三分区元数据往返 + 魔改 MD5 校验', async () => {
    const raw = fixture('sogou_scel.scel');
    const doc = await importFormatDocument(sogouScelFormat, raw);
    expect(doc.entries.length).toBeGreaterThan(50);
    expect(doc.entries.some((e) => e.pinyin && e.pinyin.length > 0)).toBe(true);

    // 三分区（主区 / 短语区 / 黑名单）与元数据回写
    const sample = [
      createEntry('中国', { code: "zhong'guo", frequency: 500 }),
      createEntry('策略', { code: "ce'lve", frequency: 120 }),
      createEntry('自定义短语测试', { code: 'zdy', section: 'phrase' }),
      createEntry('屏蔽词测试', { code: "ping'bi'ci'ce'shi", section: 'blacklist' }),
    ];
    const exported = await exportFormatDocument(sogouScelFormat, {
      entries: sample,
      docMeta: {
        sourceFormatId: 'sogou_scel',
        title: '回归测试词库',
        category: '开发测试',
        description: '三分区往返测试',
      },
      sectionStats: { main: 2, phrase: 1, blacklist: 1 },
      notices: [],
    });

    expect(detectBestFormat(exported, 'out.scel')?.formatId).toBe('sogou_scel');
    // 验证 0x0C..0x1B 搜狗定制 MD5（覆盖 0x1540 之后全部数据区）
    const expectedMd5 = computeSogouMd5(exported.subarray(0x1540));
    const dv = new DataView(exported.buffer, exported.byteOffset, exported.byteLength);
    for (let i = 0; i < 4; i++) {
      expect(dv.getUint32(0x0c + i * 4, true)).toBe(expectedMd5[i]);
    }

    const back = await importFormatDocument(sogouScelFormat, exported);
    expect(back.docMeta.title).toBe('回归测试词库');
    expect(back.sectionStats.main).toBe(2);
    expect(back.sectionStats.phrase).toBe(1);
    expect(back.sectionStats.blacklist).toBe(1);
    const byWord = new Map(back.entries.map((e) => [e.word, e]));
    expect(byWord.get('策略')?.code).toBe("ce'lue");
    expect(byWord.get('自定义短语测试')?.section).toBe('phrase');
    expect(byWord.get('屏蔽词测试')?.section).toBe('blacklist');
  });

  it('sogou_bak v2 加密版与 v3 SGPU 版真实样本导入', async () => {
    const v2 = await sogouBakFormat.import!(fixture('sogou_bak_v2.bin'));
    expect(v2.length).toBeGreaterThan(20);
    expect(v2.every((e) => e.word.length > 0)).toBe(true);

    const v3 = await sogouBakFormat.import!(fixture('sogou_bak_v3.bin'));
    expect(v3.length).toBeGreaterThan(20);
    expect(v3.some((e) => e.pinyin && e.pinyin.length > 0)).toBe(true);
  });

  it('sogou_txt 与 sogou_phrase 双向往返', async () => {
    const txtBytes = await sogouTxtFormat.export!([
      createEntry('中国', { code: "zhong'guo" }),
      createEntry('输入法', { code: 'shu ru fa' }),
    ]);
    expect(txtBytes[0]).toBe(0xef);
    expect(txtBytes[1]).toBe(0xbb);
    expect(txtBytes[2]).toBe(0xbf);
    expect(decodeTextAuto(txtBytes).trim()).toBe("'zhong'guo 中国\r\n'shu'ru'fa 输入法");
    expect(detectBestFormat(txtBytes, 'sogou.txt')?.formatId).toBe('sogou_txt');
    const txtBack = await sogouTxtFormat.import!(txtBytes);
    expect(txtBack.map((e) => `${e.word}:${e.code}`)).toEqual([
      "中国:zhong'guo",
      "输入法:shu'ru'fa",
    ]);

    const phraseBytes = await sogouPhraseFormat.export!([
      createEntry('测试短语', { code: 'csdy', rank: 2 }),
    ]);
    expect(decodeTextAuto(phraseBytes).trim()).toBe('csdy,2=测试短语');
    expect(detectBestFormat(phraseBytes, 'phrase.txt')?.formatId).toBe('sogou_phrase');
    const phraseBack = await sogouPhraseFormat.import!(phraseBytes);
    expect(phraseBack.map((e) => `${e.code},${e.rank}=${e.word}`)).toEqual(['csdy,2=测试短语']);
  });
});
